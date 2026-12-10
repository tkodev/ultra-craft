import assert from 'node:assert/strict';
import { createServer, request as requestHttp, type IncomingHttpHeaders } from 'node:http';
import { after, before, test } from 'node:test';
import { proxyBridge } from './bridge-proxy';

const host = '127.0.0.1:3140';
const origin = `http://${host}`;
const bytes = Uint8Array.of(0, 1, 128, 255);
const received: { path: string; headers: IncomingHttpHeaders; body: Buffer }[] = [];

const bridge = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const path = request.url ?? '';
  received.push({ path, headers: request.headers, body: Buffer.concat(chunks) });

  if (path === '/api/device/pair') {
    request.socket.destroy();
    return;
  }
  if (path === '/api/auth/sign-in/email') {
    response.writeHead(200, {
      'Content-Type': 'application/json',
      'Set-Cookie': ['__Secure-ultra-craft.session_token=fixture; Secure; HttpOnly', 'test=two; Secure'],
    });
    response.end('{"ok":true}');
    return;
  }
  if (path.startsWith('/api/workspace/export')) {
    response.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment; filename="Ultra-Craft.umpf"',
      'Set-Cookie': 'bridge-session=private',
    });
    response.end(bytes);
    return;
  }

  response.writeHead(409, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify({ error: 'Configuration is busy' }));
});

const env = { ULTRA_CRAFT_BRIDGE_PORT: '' };

before(async () => {
  await new Promise<void>((resolve) => bridge.listen(0, '127.0.0.1', resolve));
  const address = bridge.address();
  assert.ok(address && typeof address !== 'string');
  env.ULTRA_CRAFT_BRIDGE_PORT = String(address.port);
});

after(async () => {
  await new Promise<void>((resolve, reject) => bridge.close((error) => error ? reject(error) : resolve()));
});

function localRequest(path: string, init: RequestInit & { duplex?: 'half' } = {}) {
  const headers = new Headers(init.headers);
  if (!headers.has('host')) headers.set('host', host);
  return new Request(origin + path, { ...init, headers });
}

test('rejects non-loopback hosts, other origins, and mismatched Fetch Metadata', async () => {
  const start = received.length;
  for (const headers of [
    { host: 'ultra-craft.example', origin },
    { host: 'localhost:3140', origin },
    { host: '127.0.0.1:65536', origin },
    { origin: 'http://127.0.0.1:3141' },
    { origin: 'null' },
    { origin, 'sec-fetch-site': 'cross-site' },
    { origin, 'sec-fetch-site': 'same-site' },
    { origin, 'sec-fetch-site': 'none' },
    { 'sec-fetch-site': 'same-origin' },
  ]) {
    const request = localRequest('/api/device/pair', { method: 'POST', headers: new Headers(Object.entries(headers)) });
    assert.equal((await proxyBridge(request, env)).status, 403);
  }
  const crossSiteRead = localRequest('/api/device/status', { headers: { 'sec-fetch-site': 'cross-site' } });
  assert.equal((await proxyBridge(crossSiteRead, env)).status, 403);
  assert.equal(received.length, start);
});

test('rejects paths outside the API and paths with encoded separators', async () => {
  const start = received.length;
  for (const path of ['/api', '/settings', '/api/../settings', '/api/%2e%2e/settings', '/api/workspace%2fexport', '/api/workspace%5cexport']) {
    assert.equal((await proxyBridge(localRequest(path), env)).status, 404);
  }
  assert.equal(received.length, start);
});

test('fails closed on incomplete Docker configuration and invalid bridge ports', async () => {
  const start = received.length;
  const request = localRequest('/api/device/status');
  for (const config of [
    { ...env, ULTRA_CRAFT_MODE: 'docker' },
    { ULTRA_CRAFT_BRIDGE_PORT: 'http://localhost:3141' },
    { ULTRA_CRAFT_BRIDGE_PORT: '3140' },
    { ULTRA_CRAFT_BRIDGE_PORT: '65536' },
    { ULTRA_CRAFT_BRIDGE_PORT: '0' },
  ]) {
    assert.equal((await proxyBridge(request, config)).status, 503);
  }
  assert.equal(received.length, start);
});

test('forwards hosted cookies only through the fixed trusted backend', async () => {
  const publicOrigin = 'https://craft.example';
  const secret = 'private-server-proxy-secret-for-tests';
  const hosted = {
    ...env,
    ULTRA_CRAFT_MODE: 'docker',
    ULTRA_CRAFT_PUBLIC_ORIGIN: publicOrigin,
    ULTRA_CRAFT_PROXY_SECRET: secret,
  };
  const transport: NonNullable<Parameters<typeof proxyBridge>[2]> = (options, respond) => {
    assert.equal(options.hostname, 'server');
    return requestHttp({ ...options, hostname: '127.0.0.1' }, respond);
  };
  const start = received.length;
  const blocked = new Request(`${publicOrigin}/api/workspace/export`, {
    headers: { host: 'craft.example', origin: 'https://other.example', cookie: 'session=private' },
  });
  assert.equal((await proxyBridge(blocked, hosted, transport)).status, 403);
  assert.equal(received.length, start);

  const signIn = new Request(`${publicOrigin}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: {
      host: 'craft.example', origin: publicOrigin, cookie: 'session=private',
      'content-type': 'application/json', 'x-ultra-craft-proxy': 'caller-value', 'x-forwarded-for': '192.0.2.10',
    },
    body: '{"email":"name@example.com","password":"fixture-password"}',
  });
  const session = await proxyBridge(signIn, hosted, transport);
  assert.equal(session.status, 200);
  assert.equal(session.headers.getSetCookie().length, 2);
  const entry = received.at(-1);
  assert.ok(entry);
  assert.equal(entry.headers.host, 'craft.example');
  assert.equal(entry.headers.origin, publicOrigin);
  assert.equal(entry.headers['x-ultra-craft-proxy'], secret);
  assert.equal(entry.headers['x-forwarded-for'], undefined);
  assert.equal(entry.headers.cookie, 'session=private');

  const next = new Request(`${publicOrigin}/api/workspace/export`, { headers: { host: 'craft.example', cookie: 'session=private' } });
  const exported = await proxyBridge(next, hosted, transport);
  assert.deepEqual(exported.headers.getSetCookie(), []);
  assert.deepEqual(new Uint8Array(await exported.arrayBuffer()), bytes);
});

test('forwards bytes and the session cookie only after validating the fixed web origin', async () => {
  const request = localRequest('/api/configuration/preview?probe=example%20file&probe=other', {
    method: 'POST',
    headers: {
      origin,
      'sec-fetch-site': 'same-origin',
      'content-type': 'application/octet-stream',
      authorization: 'Bearer browser-session',
      cookie: 'browser-session=private',
      'x-forwarded-host': 'remote.invalid',
    },
    body: bytes,
  });

  const response = await proxyBridge(request, env);
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'Configuration is busy' });
  const entry = received.at(-1);
  assert.ok(entry);
  assert.equal(entry.path, '/api/configuration/preview?probe=example%20file&probe=other');
  assert.equal(entry.headers.host, host);
  assert.equal(entry.headers.origin, origin);
  assert.equal(entry.headers['sec-fetch-site'], 'same-origin');
  assert.equal(entry.headers['content-type'], 'application/octet-stream');
  assert.equal(entry.headers.authorization, undefined);
  assert.equal(entry.headers.cookie, 'browser-session=private');
  assert.equal(entry.headers['x-forwarded-host'], undefined);
  assert.deepEqual(entry.body, Buffer.from(bytes));
});

test('preserves the bytes and download headers on browser navigation', async () => {
  const response = await proxyBridge(localRequest('/api/workspace/export', {
    headers: { 'sec-fetch-site': 'none' },
  }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/octet-stream');
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="Ultra-Craft.umpf"');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('set-cookie'), null);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
});

test('rejects oversized uploads before sending any bytes to the bridge', async () => {
  const start = received.length;
  const declared = localRequest('/api/configuration/preview', {
    method: 'POST', headers: { origin, 'content-length': String(20 * 1024 * 1024 + 1) }, body: bytes,
  });
  assert.equal((await proxyBridge(declared, env)).status, 413);

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(512));
      controller.enqueue(new Uint8Array(512));
      controller.close();
    },
  });
  const chunked = localRequest('/api/device/address', { method: 'POST', headers: { origin }, body, duplex: 'half' });
  assert.equal((await proxyBridge(chunked, env)).status, 413);
  assert.equal(received.length, start);
});

test('reports an interrupted mutation without sending it again', async () => {
  const start = received.length;
  const request = localRequest('/api/device/pair', { method: 'POST', headers: { origin } });
  assert.equal((await proxyBridge(request, env)).status, 502);
  assert.equal(received.length, start + 1);
});

test('local web sign-in forwards session cookies and rejects other loopback origins', async () => {
  const response = await proxyBridge(localRequest('/api/auth/sign-in/email', {
    method: 'POST', headers: { origin, cookie: 'previous=session', 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'owner@example.com', password: 'fixture-password' }),
  }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.getSetCookie().length, 2);
  assert.equal(received.at(-1)?.headers.cookie, 'previous=session');
  const start = received.length;
  const wrongHost = new Request('http://localhost:3140/api/auth/get-session', { headers: { host: 'localhost:3140' } });
  assert.equal((await proxyBridge(wrongHost, env)).status, 403);
  assert.equal((await proxyBridge(localRequest('/api/auth/get-session'), { ...env, ULTRA_CRAFT_PUBLIC_ORIGIN: 'http://public.example' })).status, 503);
  assert.equal(received.length, start);
});
