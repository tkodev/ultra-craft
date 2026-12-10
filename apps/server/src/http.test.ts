import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { bootstrapOwner, createOwnerAuth, localOwnerId, readOwner, resetOwnerPassword, workspaceId } from '@ultra-craft/auth';
import { createRepository, openDatabase } from '@ultra-craft/database';
import { readServerConfig } from './config';
import { installHttpPolicy } from './http';
import { authenticationSecret, openWorkspaceStorage } from './storage';

const publicOrigin = new URL('https://craft.example');
const authSecret = randomBytes(32).toString('hex');
const proxySecret = randomBytes(32).toString('hex');
const stateKey = randomBytes(32).toString('base64');
const email = 'owner@example.com';
const password = 'fixture password for owner';
const exportBytes = Buffer.from([0, 123, 255, 2]);

const hostedEnv = {
  ULTRA_CRAFT_MODE: 'docker',
  ULTRA_CRAFT_PUBLIC_ORIGIN: publicOrigin.origin,
  ULTRA_CRAFT_AUTH_SECRET: authSecret,
  ULTRA_CRAFT_PROXY_SECRET: proxySecret,
  ULTRA_CRAFT_STATE_KEY: stateKey,
  ULTRA_CRAFT_DATA_DIR: '/data',
  DATABASE_URL: 'postgresql://example:fixture@database:5432/example',
};

test('Docker startup rejects missing secrets, missing PostgreSQL and non-HTTPS origins', () => {
  for (const part of Object.keys(hostedEnv).filter((name) => name !== 'ULTRA_CRAFT_MODE')) {
    assert.throws(() => readServerConfig({ ...hostedEnv, [part]: '' }), new RegExp(part));
  }
  assert.throws(() => readServerConfig({ ...hostedEnv, ULTRA_CRAFT_PUBLIC_ORIGIN: 'http://craft.example' }), /HTTPS/);
  assert.throws(() => readServerConfig({ ...hostedEnv, ULTRA_CRAFT_PUBLIC_ORIGIN: 'https://craft.example/login' }), /HTTPS/);
  assert.throws(() => readServerConfig({ ...hostedEnv, DATABASE_URL: 'file:///data/app.db' }), /PostgreSQL/);
  assert.throws(() => readServerConfig({ ...hostedEnv, ULTRA_CRAFT_AUTH_SECRET: proxySecret }), /must differ/);
  assert.equal(readServerConfig({}).mode, 'local');
  assert.equal(readServerConfig({}).origin.origin, 'http://127.0.0.1:3140');
  assert.equal(readServerConfig({ ULTRA_CRAFT_PUBLIC_ORIGIN: 'https://[::1]:3140' }).origin.origin, 'https://[::1]:3140');
  assert.throws(() => readServerConfig({ ULTRA_CRAFT_PUBLIC_ORIGIN: 'http://craft.example:3140' }), /loopback/);
  assert.throws(() => readServerConfig({ ULTRA_CRAFT_PUBLIC_ORIGIN: 'https://craft.example' }), /loopback/);
});

test('hosted auth gates exports and assets, closes signup, revokes sessions and throttles sign-ins', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ultra-hosted-http-'));
  try {
    const database = await openDatabase({ mode: 'local', directory });
    try {
      await database.migrate();
      const auth = createOwnerAuth(database.db, publicOrigin.origin, authSecret);
      await bootstrapOwner(database.db, email, password);
      await assert.rejects(bootstrapOwner(database.db, 'another@example.com', password), /already been provisioned/);
      const owner = await readOwner(database.db);
      assert.ok(owner);
      const repository = createRepository(database.db, { workspaceId, ownerId: owner.id, encryptionKey: stateKey });
      await repository.initialize();

      let hardwareRequests = 0;
      const server = createServer(async (incoming, response) => {
        hardwareRequests++;
        assert.match(incoming.headers.host ?? '', /^127\.0\.0\.1:/);
        assert.equal(incoming.headers.cookie, undefined);
        assert.equal(incoming.headers['x-ultra-craft-proxy'], undefined);
        if (incoming.url === '/api/workspace/prepare-module') {
          const chunks: Buffer[] = [];
          for await (const chunk of incoming) chunks.push(chunk);
          const input = JSON.parse(Buffer.concat(chunks).toString());
          if (input.operation === 'verify-vivo' && !input.confirm) {
            response.writeHead(400);
            return response.end('{"error":"Confirm the display"}');
          }
          const vivoDeployment = input.operation === 'verify-vivo' ? null : { phase: 'verification-required' };
          return response.end(JSON.stringify({ vivoDeployment }));
        }
        response.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="project.umpf"' });
        response.end(exportBytes);
      });
      const config = readServerConfig(hostedEnv);
      assert.equal(config.mode, 'docker');
      installHttpPolicy(server, { ...config, auth, ownerId: owner.id, repository });
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const address = server.address();
      assert.ok(address && typeof address !== 'string');
      const port = address.port;

      async function send(path: string, options: { method?: string; cookie?: string; origin?: string; direct?: boolean; fakeForwardedIP?: string; data?: object } = {}) {
        const method = options.method ?? 'GET';
        const headers: Record<string, string> = { host: publicOrigin.host };
        if (!options.direct) headers['x-ultra-craft-proxy'] = proxySecret;
        if (options.cookie) headers.cookie = options.cookie;
        if (options.fakeForwardedIP) headers['x-forwarded-for'] = options.fakeForwardedIP;
        if (method === 'POST' || options.origin) headers.origin = options.origin ?? publicOrigin.origin;
        const body = options.data ? JSON.stringify(options.data) : undefined;
        if (body) headers['content-type'] = 'application/json';

        return new Promise<{ status: number; body: Buffer; headers: import('node:http').IncomingHttpHeaders }>((resolve, reject) => {
          const exchange = request({ port, hostname: '127.0.0.1', method, path, headers, agent: false }, async (response) => {
            try {
              const chunks: Buffer[] = [];
              for await (const chunk of response) chunks.push(chunk);
              resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks), headers: response.headers });
            } catch (error) {
              reject(error);
            }
          });
          exchange.on('error', reject);
          exchange.end(body);
        });
      }

      try {
        const health = await send('/api/health', { direct: true });
        assert.deepEqual(JSON.parse(health.body.toString()), { ok: true });
        assert.deepEqual(JSON.parse((await send('/api/runtime')).body.toString()), {
          mode: 'docker', authRequired: true, capabilities: { macHostActions: false },
        });
        assert.equal((await send('/api/workspace/export', { direct: true })).status, 403);
        assert.equal((await send('/api/workspace/export')).status, 401);
        assert.equal((await send('/api/marketplace/media?index=0')).status, 401);
        assert.equal((await send('/api/workspace/preview?asset=1')).status, 401);
        assert.equal((await send('/api/device/screen', { method: 'POST' })).status, 401);
        assert.equal((await send('/api/preferences')).status, 401);
        assert.equal((await send('/app.mjs')).status, 404);
        assert.equal((await send('/api/auth/sign-up/email', { method: 'POST', data: { email, password } })).status, 404);
        assert.equal((await send('/api/auth/setup', { method: 'POST', data: { email, password } })).status, 404);
        const crossorigin = await send('/api/auth/sign-in/email', { method: 'POST', origin: 'https://other.example', data: { email, password } });
        assert.equal(crossorigin.status, 403);
        assert.equal(crossorigin.headers['access-control-allow-origin'], undefined);
        assert.equal(hardwareRequests, 0);

        const signIn = async () => {
          const result = await send('/api/auth/sign-in/email', { method: 'POST', data: { email, password } });
          assert.equal(result.status, 200, result.body.toString());
          assert.deepEqual(JSON.parse(result.body.toString()), { ok: true });
          const sessionCookie = result.headers['set-cookie']?.find((entry) => entry.includes('session_token='));
          assert.ok(sessionCookie);
          assert.match(sessionCookie, /; Secure/i);
          assert.match(sessionCookie, /; HttpOnly/i);
          assert.match(sessionCookie, /; SameSite=Lax/i);
          return sessionCookie.split(';', 1)[0];
        };
        const cookie = await signIn();
        assert.equal(await auth.session(new Headers({ cookie }), 'other-workspace-owner'), null);
        const sessionResponse = JSON.parse((await send('/api/auth/get-session', { cookie })).body.toString());
        assert.equal(sessionResponse.user.email, email);
        assert.deepEqual(Object.keys(sessionResponse.session), ['expiresAt']);
        assert.equal((await send('/api/workspace/export', { cookie, direct: true })).status, 403);
        const exported = await send('/api/workspace/export', { cookie });
        assert.equal(exported.status, 200);
        assert.deepEqual(exported.body, exportBytes);
        assert.equal(exported.headers['content-disposition'], 'attachment; filename="project.umpf"');
        assert.equal(hardwareRequests, 1);
        assert.equal((await send('/api/store/enable', { method: 'POST', cookie, data: { enabled: true } })).status, 403);
        assert.equal(hardwareRequests, 1);

        const vivo = (operation: string, confirm: boolean) => send('/api/workspace/prepare-module', {
          method: 'POST', cookie, data: { operation, confirm },
        });
        assert.equal((await vivo('verify-vivo', false)).status, 400);
        assert.equal((await vivo('apply-vivo', true)).status, 200);
        assert.equal((await vivo('apply-vivo', true)).status, 409);
        assert.equal((await vivo('verify-vivo', false)).status, 400);
        assert.equal((await vivo('apply-vivo', true)).status, 409);
        assert.equal((await vivo('verify-vivo', true)).status, 200);
        assert.equal((await vivo('apply-vivo', true)).status, 200);

        assert.equal((await send('/api/preferences', { method: 'POST', cookie, origin: 'https://other.example', data: { theme: 'dark' } })).status, 403);
        assert.equal((await send('/api/preferences', { method: 'POST', cookie, data: { theme: 'dark' } })).status, 200);
        assert.deepEqual(JSON.parse((await send('/api/preferences', { cookie })).body.toString()), { theme: 'dark' });
        assert.equal((await send('/api/auth/sign-out', { method: 'POST', cookie })).status, 200);
        assert.equal((await send('/api/workspace/export', { cookie })).status, 401);

        const resetCookie = await signIn();
        await resetOwnerPassword(database.db, 'replacement fixture password');
        assert.equal((await send('/api/workspace/export', { cookie: resetCookie })).status, 401);

        const statuses = [];
        for (let index = 0; index < 6; index++) {
          const response = await send('/api/auth/sign-in/email', {
            method: 'POST', data: { email, password }, fakeForwardedIP: `192.0.2.${index + 1}`,
          });
          statuses.push(response.status);
          if (response.status === 429) assert.ok(Number(response.headers['retry-after']) > 0);
        }
        assert.ok(statuses.includes(401));
        assert.ok(statuses.includes(429));
      } finally {
        await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      }
    } finally {
      await database.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('local owner setup preserves the workspace and gates every API until sign-in', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ultra-local-http-'));
  try {
    const config = readServerConfig({ ULTRA_CRAFT_DATA_DIR: directory, ULTRA_CRAFT_STATE_KEY: stateKey });
    assert.equal(config.mode, 'local');
    const { database, owner, repository } = await openWorkspaceStorage(config);
    try {
      assert.equal(owner.id, localOwnerId);
      assert.equal(await readOwner(database.db), null);
      await repository.updatePreferences({ theme: 'dark' });
      const stored = { token: 'fixture-pairing-token', clientId: 'fixture-client', serialNo: 'fixture-serial' };
      await repository.writeState('corebar-auth.json', stored);

      const secret = await authenticationSecret(config);
      assert.equal(Buffer.from(secret, 'base64').length, 32);
      assert.equal((await stat(join(directory, 'application-auth.key'))).mode & 0o777, 0o600);
      assert.equal(await authenticationSecret(config), secret);
      const auth = createOwnerAuth(database.db, config.origin.origin, secret);
      let forwarded = 0;
      const server = createServer((request, response) => {
        forwarded++;
        assert.equal(request.headers.host, `127.0.0.1:${config.port}`);
        assert.equal(request.headers.cookie, undefined);
        response.writeHead(200, { 'Content-Type': 'application/octet-stream' });
        response.end(exportBytes);
      });
      installHttpPolicy(server, {
        ...config, repository, auth, ownerId: owner.id,
        setup: {
          required: async () => (await readOwner(database.db)) === null,
          provision: (email, secret) => bootstrapOwner(database.db, email, secret, 'local'),
        },
      });
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const address = server.address();
      assert.ok(address && typeof address !== 'string');
      const port = address.port;
      const send = (path: string, { body, cookie, headers }: { body?: object; cookie?: string; headers?: HeadersInit } = {}) => {
        const supplied = new Headers(headers);
        if (!supplied.has('host')) supplied.set('host', config.origin.host);
        if (cookie) supplied.set('cookie', cookie);
        if (body && !supplied.has('origin')) supplied.set('origin', config.origin.origin);
        return new Promise<Response>((resolve, reject) => {
          const exchange = request({ hostname: '127.0.0.1', port, path, method: body ? 'POST' : 'GET', headers: Object.fromEntries(supplied) }, async response => {
            try {
              const chunks: Buffer[] = [];
              for await (const chunk of response) chunks.push(chunk);
              const returned = new Headers();
              for (let index = 0; index < response.rawHeaders.length; index += 2) {
                returned.append(response.rawHeaders[index], response.rawHeaders[index + 1]);
              }
              resolve(new Response(Buffer.concat(chunks), { status: response.statusCode, headers: returned }));
            } catch (error) {
              reject(error);
            }
          });
          exchange.on('error', reject);
          exchange.end(body && JSON.stringify(body));
        });
      };
      const setup = '/api/auth/setup';
      const exportPath = '/api/workspace/export';

      try {
        assert.equal((await (await send('/api/runtime')).json()).setupRequired, true);
        assert.equal((await send('/api/runtime', { headers: { host: 'localhost:3140' } })).status, 403);
        assert.equal((await send('/api/runtime', { headers: { host: `127.0.0.1:${address.port}` } })).status, 403);
        assert.equal(await (await send('/api/auth/get-session')).json(), null);
        assert.equal((await send('/')).status, 404);
        assert.equal((await send('/app.mjs')).status, 404);
        assert.equal((await send(exportPath)).status, 401);
        assert.equal((await send('/api/settings')).status, 401);
        assert.equal((await send('/api/workspace/deploy', { body: { revision: 'fixture' } })).status, 401);
        const credentials = { email, password };
        assert.equal((await send(setup, { body: credentials, headers: { origin: 'http://localhost:3140' } })).status, 403);
        assert.equal((await send(setup, { body: credentials, headers: { 'sec-fetch-site': 'same-site' } })).status, 403);
        assert.equal((await send(setup, { body: { email, password: 'small' } })).status, 400);
        assert.equal((await send('/api/auth/sign-up/email', { body: credentials })).status, 404);
        assert.equal(forwarded, 0);

        const attempts = await Promise.all([send(setup, { body: credentials }), send(setup, { body: credentials })]);
        assert.deepEqual(attempts.map(result => result.status).sort(), [200, 409]);
        const provisioned = attempts.find(result => result.ok);
        assert.ok(provisioned);
        assert.deepEqual(await provisioned.json(), { ok: true });
        assert.deepEqual(await readOwner(database.db), { id: localOwnerId, email });
        assert.deepEqual(await repository.readState('corebar-auth.json'), stored);
        assert.equal((await (await send('/api/runtime')).json()).setupRequired, false);
        assert.equal((await send(setup, { body: credentials })).status, 409);
        assert.equal((await send(exportPath)).status, 401);

        async function signIn(password: string) {
          const result = await send('/api/auth/sign-in/email', { body: { email, password } });
          assert.equal(result.status, 200, await result.text());
          const cookie = result.headers.getSetCookie().find(value => value.includes('session_token='));
          assert.ok(cookie);
          assert.match(cookie, /; HttpOnly/i);
          assert.match(cookie, /; SameSite=Lax/i);
          assert.doesNotMatch(cookie, /; Secure/i);
          return cookie.split(';', 1)[0];
        }

        const cookie = await signIn(password);
        assert.equal((await (await send('/api/auth/get-session', { cookie })).json()).user.email, email);
        assert.deepEqual(await (await send('/api/preferences', { cookie })).json(), { theme: 'dark' });
        assert.equal((await send('/app.mjs', { cookie })).status, 404);
        const exported = await send(exportPath, { cookie });
        assert.equal(exported.status, 200);
        assert.deepEqual(Buffer.from(await exported.arrayBuffer()), exportBytes);
        assert.equal(forwarded, 1);
        assert.equal((await send('/api/auth/sign-out', { cookie, body: {} })).status, 200);
        assert.equal((await send(exportPath, { cookie })).status, 401);

        const expired = await signIn(password);
        const replacement = 'replacement fixture password';
        await resetOwnerPassword(database.db, replacement);
        assert.equal((await send(exportPath, { cookie: expired })).status, 401);
        assert.equal((await send(exportPath, { cookie: await signIn(replacement) })).status, 200);
      } finally {
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      }
    } finally {
      await database.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
