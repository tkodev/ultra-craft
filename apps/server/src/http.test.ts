import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { bootstrapOwner, createOwnerAuth, localOwnerId, readOwner, resetOwnerPassword, workspaceId } from '@ultra-craft/auth';
import { createRepository, openDatabase } from '@ultra-craft/database';
import Fastify from 'fastify';
import { createApp } from './app';
import { readConfig } from './config.mjs';
import { readServerConfig } from './config';
import { createCorebarManager } from './modules/device/corebar-manager.mjs';
import { executeDomainRoute, installHttpPolicy } from './http';
import { createNativeWorkspace } from './modules/workspace/native-workspace.mjs';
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

function createPolicyFixture() {
  const app = Fastify({ exposeHeadRoutes: false });
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));
  return app;
}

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

test('hosted auth gates exports and assets, closes signup, revokes sessions and throttles sign-ins', async (t) => {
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
      const app = createPolicyFixture();
      app.post('/api/workspace/prepare-module', { bodyLimit: 4 * 1024 * 1024 }, (request, reply) =>
        executeDomainRoute(request, reply, async () => {
          hardwareRequests++;
          assert.ok(Buffer.isBuffer(request.body));
          const input = JSON.parse(request.body.toString());
          if (input.operation === 'verify-vivo' && !input.confirm) {
            reply.code(400);
            return { error: 'Confirm the display' };
          }
          const vivoDeployment = input.operation === 'verify-vivo' ? null : { phase: 'verification-required' };
          return { vivoDeployment };
        }));
      app.get('/api/workspace/export', async (request, reply) => {
        hardwareRequests++;
        assert.equal(request.headers.host, publicOrigin.host);
        assert.equal(request.headers.cookie, undefined);
        assert.equal(request.headers['x-ultra-craft-proxy'], undefined);
        reply.type('application/octet-stream').header('Content-Disposition', 'attachment; filename="project.umpf"');
        return exportBytes;
      });
      const config = readServerConfig(hostedEnv);
      assert.equal(config.mode, 'docker');
      installHttpPolicy(app, { ...config, auth, ownerId: owner.id, repository });

      async function send(path: string, options: { method?: 'GET' | 'POST'; cookie?: string; origin?: string; direct?: boolean; fakeForwardedIP?: string; data?: object | string } = {}) {
        const method = options.method ?? 'GET';
        const headers: Record<string, string> = { host: publicOrigin.host };
        if (!options.direct) headers['x-ultra-craft-proxy'] = proxySecret;
        if (options.cookie) headers.cookie = options.cookie;
        if (options.fakeForwardedIP) headers['x-forwarded-for'] = options.fakeForwardedIP;
        if (method === 'POST' || options.origin) headers.origin = options.origin ?? publicOrigin.origin;
        const payload = typeof options.data === 'string' ? options.data : JSON.stringify(options.data);
        if (payload !== undefined) headers['content-type'] = 'application/json';
        const response = await app.inject({ method, url: path, headers, payload });
        return { status: response.statusCode, body: response.rawPayload, headers: response.headers };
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
        const signInPath = '/api/auth/sign-in/email';
        const oversized = JSON.stringify({ email, password: 'x'.repeat(10_000) });
        assert.equal((await send(signInPath, { method: 'POST', data: oversized })).status, 413);
        assert.equal((await send(signInPath, { method: 'POST', data: oversized, direct: true })).status, 403);
        assert.deepEqual(JSON.parse((await send(signInPath, { method: 'POST', data: '{' })).body.toString()), {
          error: 'Invalid JSON request',
        });
        assert.equal(hardwareRequests, 0);

        const signIn = async () => {
          const result = await send('/api/auth/sign-in/email', { method: 'POST', data: { email, password } });
          assert.equal(result.status, 200, result.body.toString());
          assert.deepEqual(JSON.parse(result.body.toString()), { ok: true });
          const cookies = result.headers['set-cookie'];
          assert.ok(Array.isArray(cookies));
          const sessionCookie = cookies.find((entry) => entry.includes('session_token='));
          assert.ok(sessionCookie);
          assert.match(sessionCookie, /; Secure/i);
          assert.match(sessionCookie, /; HttpOnly/i);
          assert.match(sessionCookie, /; SameSite=Lax/i);
          return sessionCookie.split(';', 1)[0];
        };
        const cookie = await signIn();
        assert.equal(await auth.session(new Headers({ cookie }), 'other-workspace-owner'), null);

        await t.test('the app authenticates before dispatch and retains uncertain deployment leases', async () => {
          const deployCalls: unknown[] = [];
          const artifactsDirectory = join(directory, 'fixture');
          const source = join(artifactsDirectory, 'source.umpf');
          const corebarManager = createCorebarManager('', {
            stateFile: join(artifactsDirectory, 'corebar-auth.json'),
            discover: async () => { throw new Error('Unexpected device discovery'); },
            connect: async () => { throw new Error('Unexpected device connection'); },
          });
          const nativeWorkspace = createNativeWorkspace({
            source,
            workingCopy: join(artifactsDirectory, 'working.umpf'),
            directory: join(artifactsDirectory, 'workspace'),
            device: corebarManager,
            openUrl: undefined,
            ownedAssetsTransport: undefined,
          });
          nativeWorkspace.deploy = async (input: unknown) => {
            deployCalls.push(input);
            return { phase: 'verification-required' };
          };
          const domainApp = createApp(readConfig({ NATIVE_PROJECT_FILE: source }), {
            artifactsDirectory, nativeWorkspace, corebarManager,
          });
          installHttpPolicy(domainApp, { ...config, auth, ownerId: owner.id, repository });
          try {
            const headers = { host: publicOrigin.host, origin: publicOrigin.origin, 'x-ultra-craft-proxy': proxySecret };
            const deploy = { method: 'POST' as const, url: '/api/workspace/deploy', payload: { revision: 'fixture' } };
            assert.equal((await domainApp.inject({ ...deploy, headers })).statusCode, 401);
            assert.deepEqual(deployCalls, []);
            const authenticated = { ...deploy, headers: { ...headers, cookie } };
            assert.equal((await domainApp.inject(authenticated)).statusCode, 200);
            assert.equal((await domainApp.inject(authenticated)).statusCode, 409);
            assert.deepEqual(deployCalls, [deploy.payload]);
            const oversized = await domainApp.inject({
              method: 'POST', url: '/api/workspace/prepare-module', headers: authenticated.headers,
              payload: 'x'.repeat(4 * 1024 * 1024 + 1),
            });
            assert.equal(oversized.statusCode, 413);
          } finally {
            await domainApp.close();
          }
        });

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
        assert.equal((await send('/api/workspace/prepare-module', { method: 'POST', cookie, data: '{' })).status, 400);
        assert.equal(hardwareRequests, 1);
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
        await app.close();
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
      const app = createPolicyFixture();
      app.get('/api/workspace/export', async (request, reply) => {
        forwarded++;
        assert.equal(request.headers.host, config.origin.host);
        assert.equal(request.headers.cookie, undefined);
        reply.type('application/octet-stream');
        return exportBytes;
      });
      installHttpPolicy(app, {
        ...config, repository, auth, ownerId: owner.id,
        setup: {
          required: async () => (await readOwner(database.db)) === null,
          provision: (email, secret) => bootstrapOwner(database.db, email, secret, 'local'),
        },
      });
      const send = async (path: string, { body, cookie, headers }: { body?: object; cookie?: string; headers?: HeadersInit } = {}) => {
        const supplied = new Headers(headers);
        if (!supplied.has('host')) supplied.set('host', config.origin.host);
        if (cookie) supplied.set('cookie', cookie);
        if (body && !supplied.has('origin')) supplied.set('origin', config.origin.origin);
        const response = await app.inject({
          method: body ? 'POST' : 'GET', url: path, headers: Object.fromEntries(supplied),
          payload: JSON.stringify(body),
        });
        const returned = new Headers();
        for (const [name, values] of Object.entries(response.headers)) {
          for (const value of [values].flat()) {
            if (value !== undefined) returned.append(name, String(value));
          }
        }
        return new Response(new Uint8Array(response.rawPayload), { status: response.statusCode, headers: returned });
      };
      const setup = '/api/auth/setup';
      const exportPath = '/api/workspace/export';

      try {
        assert.equal((await (await send('/api/runtime')).json()).setupRequired, true);
        assert.equal((await send('/api/runtime', { headers: { host: 'localhost:3140' } })).status, 403);
        assert.equal((await send('/api/runtime', { headers: { host: `127.0.0.1:${config.port}` } })).status, 403);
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
        await app.close();
      }
    } finally {
      await database.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
