import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { ConnectionOptions } from 'node:tls';
import { CorebarSession, connectCorebar } from './corebar-session.ts';
import type { CorebarMessage } from './corebar-session.ts';
import { isRecord } from './record.ts';

class Socket extends EventEmitter {
  sent: CorebarMessage[] = []; destroyed = false;
  write(data: string, callback?: (error?: Error | null) => void) {
    const message: unknown = JSON.parse(data);
    assert.ok(isRecord(message));
    this.sent.push(message);
    callback?.();
  }
  destroy() { this.destroyed = true; }
  reply(data: CorebarMessage) { this.emit('data', Buffer.from(JSON.stringify(data) + '\n')); }
}
test('event replies optionally include the correlated native metrics data without opening a request',()=>{
 const socket=new Socket(),session=new CorebarSession(socket),request={id:'metric-query',act:1000000,data:{type:'CPU'}};session.reply(request,200,{type:'CPU',payload:42});assert.deepEqual(socket.sent,[{id:'metric-query',act:1000000,code:200,data:{type:'CPU',payload:42}}]);assert.equal(session.pending.size,0);session.reply(request,503);assert.deepEqual(socket.sent[1],{id:'metric-query',act:1000000,code:503});session.close();session.reply(request,200,{payload:0});assert.equal(socket.sent.length,2);
});
test('pairing waits for physical approval and returns the token only after final acknowledgement', async () => {
  const socket = new Socket(), session = new CorebarSession(socket);
  let pending = false, settled = false;
  const pairing = session.pair('stable-client-id', 'Ultra Craft', () => { pending = true; }).then(token => { settled = true; return token; });
  const request = socket.sent[0];
  assert.equal(request.act, 101); assert.deepEqual(request.data, { id: 'stable-client-id', name: 'Ultra Craft' });
  socket.reply({ id: request.id, act: 101, code: 200, data: { state: 0 } });
  await Promise.resolve(); assert.equal(pending, true); assert.equal(settled, false);
  socket.reply({ id: request.id, act: 101, code: 200, data: { state: 1, token: 'private-token' } });
  assert.equal(await pairing, 'private-token'); assert.equal(session.authenticated, true);
  session.close();
});
test('session matches request IDs across split/multiple frames and closes on invalid JSON', async () => {
  const socket = new Socket(), session = new CorebarSession(socket);
  const one = session.request(20, {}), two = session.request(1002, {});
  const raw = JSON.stringify({ id: socket.sent[1].id, code: 200, data: 'second' }) + '\n' + JSON.stringify({ id: socket.sent[0].id, code: 200, data: 'first' }) + '\n';
  socket.emit('data', Buffer.from(raw.slice(0, 15))); socket.emit('data', Buffer.from(raw.slice(15)));
  assert.equal((await one).data, 'first'); assert.equal((await two).data, 'second');
  socket.emit('data', Buffer.from('invalid\n')); assert.equal(socket.destroyed, true);
});
test('denied and timed-out pairing rejects without authenticating', async () => {
  const socket = new Socket(), session = new CorebarSession(socket, { timeoutMs: 20 });
  const rejected = session.pair('id', 'name'); socket.reply({ id: socket.sent[0].id, code: -1, msg: 'private-info' });
  await assert.rejects(rejected, /rejected/); assert.equal(session.authenticated, false);
  await assert.rejects(session.pair('id', 'name'), /timed out/); session.close();
});
test('TLS connection requires the release certificate pin and never disables verification', async () => {
  const socket = new Socket();
  let options: ConnectionOptions | undefined;
  const connected = connectCorebar('192.0.2.1', { connectImpl: input => { options = input; setImmediate(() => socket.emit('secureConnect')); return socket; } });
  const session = await connected;
  assert.ok(options);
  assert.equal(options.rejectUnauthorized, true); assert.equal(options.minVersion, 'TLSv1.3');
  assert.ok(options.checkServerIdentity);
  assert.ok(options.checkServerIdentity('ignored', {
    ca: false, raw: Buffer.alloc(0), subject: {}, issuer: {},
    valid_from: '', valid_to: '', serialNumber: '', fingerprint: '', fingerprint256: 'wrong', fingerprint512: '',
  }) instanceof Error);
  assert.equal(options.allowPartialTrustChain, true); session.close();
});

test('install events cannot settle a command acknowledgement and host pushes need no code',async()=>{
  const socket=new Socket(),session=new CorebarSession(socket);const events: CorebarMessage[]=[];const remove=session.subscribe(m=>events.push(m));
  let settled=false;const request=session.request(30600,{type:1}).then(v=>{settled=true;return v;});const id=socket.sent[0].id;
  socket.reply({id,act:30601,data:{type:'STATUS',result:'DOWNLOADING'}});await Promise.resolve();assert.equal(settled,false);
  socket.reply({id:'push',act:1000000,data:{type:'PC_CONTROL'}});assert.equal(events.length,2);session.reply(events[1]);assert.equal(socket.sent[1].code,200);
  socket.reply({id,act:30600,code:200});await request;remove();session.close();
});

test('module discovery and pairing events reach subscribers without settling command acknowledgements',async()=>{
 const socket=new Socket(),session=new CorebarSession(socket),events: CorebarMessage[]=[];
 const unsubscribe=session.subscribe(event=>events.push(event));
 for(const [command,event] of [[30100,30102],[30103,30104]]){
  let settled=false;
  const pending=session.request(command,{}).then(value=>{settled=true;return value;});
  const lastRequest=socket.sent.at(-1);assert.ok(lastRequest);
  const id=lastRequest.id;
  socket.reply({id,act:event,code:200,data:{serialNumber:'0000000000000001'}});
  await Promise.resolve();assert.equal(settled,false);
  assert.equal(events.at(-1)?.act,event);
  socket.reply({id,act:command,code:200});await pending;
 }
 unsubscribe();socket.reply({act:30102,code:200,data:{}});
 assert.equal(events.length,2);assert.equal(session.pending.size,0);session.close();
});
