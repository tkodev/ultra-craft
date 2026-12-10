import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApp } from './app.ts';
import { readConfig } from './config.mjs';
import { configurationLimit } from './modules/configuration/configuration.mjs';
import { fileStateStore } from './state-store.mjs';

async function fixture(t, dependencies) {
  const artifactsDirectory = await mkdtemp(join(tmpdir(), 'ultra-configuration-route-'));
  const app = createApp(readConfig({}), { ...dependencies, artifactsDirectory });
  const clients = new Set();
  const closed = Promise.withResolvers();
  app.server.on('request', (incoming, response) => {
    if (incoming.headers['x-fixture-track-close'] === 'yes') response.once('close', closed.resolve);
  });
  t.after(async () => {
    for (const client of clients) client.destroy();
    await app.close();
    await rm(artifactsDirectory, { recursive: true, force: true });
  });

  const origin = await app.listen({ host: '127.0.0.1', port: 0 });
  function post(path, contentLength, trackClose = false) {
    const client = request(new URL(path, origin), {
      method: 'POST',
      agent: false,
      headers: {
        Origin: origin,
        'Content-Length': String(contentLength),
        ...(trackClose ? { 'X-Fixture-Track-Close': 'yes' } : {}),
      },
    });
    clients.add(client);
    client.on('error', () => {});
    client.once('close', () => clients.delete(client));
    return client;
  }
  async function configurationStatus() {
    return (await app.inject({ url: '/api/configuration', headers: { Host: new URL(origin).host } })).statusCode;
  }
  return { post, configurationStatus, closed: closed.promise };
}

async function responseFor(client) {
  const [response] = await once(client, 'response');
  const chunks = [];
  for await (const chunk of response) chunks.push(chunk);
  return { status: response.statusCode, body: JSON.parse(Buffer.concat(chunks).toString()) };
}

test('concurrent preview uploads reject before buffering and a disconnected upload frees the reservation', { timeout: 5_000 }, async (t) => {
  const initializing = Promise.withResolvers();
  const f = await fixture(t, {
    stateStore: {
      ...fileStateStore,
      async readJson(path) {
        if (path.endsWith(join('configurations', 'selection.json'))) initializing.resolve();
        return fileStateStore.readJson(path);
      },
    },
  });

  const first = f.post('/api/configuration/preview', configurationLimit, true);
  first.write('partial upload');
  await initializing.promise;

  const second = f.post('/api/configuration/preview', configurationLimit);
  const secondResponse = responseFor(second);
  second.flushHeaders();
  const busy = await secondResponse;
  assert.equal(busy.status, 409);
  assert.match(busy.body.error, /^Configuration is busy or unavailable\./);
  second.destroy();

  first.destroy();
  await f.closed;
  assert.equal(await f.configurationStatus(), 200);
});

test('a rejected oversized configuration upload releases its reservation', { timeout: 5_000 }, async (t) => {
  const f = await fixture(t);
  const client = f.post('/api/configuration/preview', configurationLimit + 1);
  const rejected = responseFor(client);
  client.flushHeaders();
  assert.deepEqual(await rejected, { status: 400, body: { error: 'Request too large' } });
  assert.equal(await f.configurationStatus(), 200);
});

test('disconnecting an active deployment keeps configuration reserved until dispatch finishes', { timeout: 5_000 }, async (t) => {
  const deploying = Promise.withResolvers();
  const finish = Promise.withResolvers();
  t.after(finish.resolve);
  const f = await fixture(t, {
    nativeWorkspace: {
      async deploy() {
        deploying.resolve();
        await finish.promise;
        return { phase: 'ready' };
      },
    },
  });
  const body = JSON.stringify({ revision: 'fixture' });
  const client = f.post('/api/workspace/deploy', Buffer.byteLength(body), true);
  client.end(body);
  await deploying.promise;

  client.destroy();
  await f.closed;
  assert.equal(await f.configurationStatus(), 409);

  finish.resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(await f.configurationStatus(), 200);
});
