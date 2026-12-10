import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { OwnerSetupError, type createOwnerAuth } from '@ultra-craft/auth';
import type { createRepository } from '@ultra-craft/database';
import { supportsMacHostActions, type ServerConfig } from './config';
import { hardwareOperation, observeOutcome } from './hardware-operation';

type Repository = ReturnType<typeof createRepository>;
type Dependencies = Pick<Repository, 'getPreferences' | 'updatePreferences' | 'withHardwareOperation'>;
type Auth = ReturnType<typeof createOwnerAuth>;
type RuntimePolicy = ((Extract<ServerConfig, { mode: 'local' }> & {
  setup: { required(): Promise<boolean>; provision(email: string, password: string): Promise<void> };
}) | Extract<ServerConfig, { mode: 'docker' }>) & {
  ownerId: string;
  auth: Auth;
  repository: Dependencies;
};

const apiPath = /^\/api(?:\/[a-z0-9-]+)+$/;
const authEndpoints = new Set(['/api/auth/sign-in/email', '/api/auth/sign-out']);
type LegacyRequest = Pick<IncomingMessage, 'url' | 'headers' | 'method' | typeof Symbol.asyncIterator>;

class BadRequest extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function sendJson(response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

function reject(status: number, message: string): never {
  throw new BadRequest(status, message);
}

function matchesSecret(actual: string | string[] | undefined, secret: string) {
  if (typeof actual !== 'string' || actual.length !== secret.length) return false;
  const candidate = Buffer.from(actual);
  const expected = Buffer.from(secret);
  return candidate.byteLength === expected.byteLength && timingSafeEqual(candidate, expected);
}

function allowRequest(request: IncomingMessage, policy: RuntimePolicy) {
  if (request.headers.host !== policy.origin.host
    || (policy.mode === 'docker' && !matchesSecret(request.headers['x-ultra-craft-proxy'], policy.proxySecret))) {
    reject(403, 'Request is outside the configured ingress');
  }

  const readOnly = request.method === 'GET' || request.method === 'HEAD';
  const site = request.headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin' && !(readOnly && site === 'none')) {
    reject(403, 'Same-origin access only');
  }

  if ((!readOnly || request.headers.origin !== undefined) && request.headers.origin !== policy.origin.origin) {
    reject(403, 'Same-origin access only');
  }
}

function authenticationHeaders(request: IncomingMessage) {
  // A single-owner installation shares one login throttle across all clients.
  const headers = new Headers({ 'x-ultra-craft-auth-ip': '127.0.0.1' });
  for (const key of ['cookie', 'origin', 'sec-fetch-site', 'user-agent']) {
    const value = request.headers[key];
    if (typeof value === 'string') headers.set(key, value);
  }
  return headers;
}

async function readBody(request: IncomingMessage, limit: number) {
  if (Number(request.headers['content-length']) > limit) reject(413, 'Request too large');

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.byteLength;
    if (size > limit) reject(413, 'Request too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

function parseBody(bytes: Buffer): unknown {
  try {
    return JSON.parse(bytes.toString('utf8'));
  } catch {
    reject(400, 'Invalid JSON request');
  }
}

async function readJson(request: IncomingMessage) {
  return parseBody(await readBody(request, 10_000));
}

async function readCredentials(request: IncomingMessage) {
  const input = await readJson(request);
  if (!input || typeof input !== 'object' || !('email' in input) || typeof input.email !== 'string'
    || !('password' in input) || typeof input.password !== 'string') {
    reject(400, 'Enter email and password');
  }
  return { email: input.email, password: input.password };
}

async function handleLocalSetup(request: IncomingMessage, response: ServerResponse, policy: Extract<RuntimePolicy, { mode: 'local' }>) {
  if (request.method !== 'POST') reject(405, 'Method not allowed');
  if (!await policy.setup.required()) reject(409, 'Owner has already been provisioned');
  const { email, password } = await readCredentials(request);
  try {
    await policy.setup.provision(email, password);
  } catch (error) {
    if (error instanceof OwnerSetupError) reject(error.kind === 'conflict' ? 409 : 400, error.message);
    throw error;
  }
  sendJson(response, 200, { ok: true });
}

async function handleAuthWrite(
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  policy: RuntimePolicy,
  headers: Headers,
) {
  if (request.method !== 'POST') reject(405, 'Method not allowed');
  headers.set('content-type', 'application/json');
  const signingIn = path === '/api/auth/sign-in/email';
  let body = '{}';
  if (signingIn) {
    body = JSON.stringify(await readCredentials(request));
  } else {
    request.resume();
  }

  const result = await policy.auth.handle(new Request(policy.origin.origin + path, { method: 'POST', headers, body }));
  const resultBody = await result.json();
  if (result.ok && signingIn && resultBody?.user?.id !== policy.ownerId) reject(401, 'Invalid email or password');

  const cookies = result.headers.getSetCookie();
  if (cookies.length) response.setHeader('Set-Cookie', cookies);
  const retryAfter = result.headers.get('retry-after') ?? result.headers.get('x-retry-after');
  if (retryAfter) response.setHeader('Retry-After', retryAfter);
  sendJson(response, result.status, result.ok ? { ok: true } : resultBody);
}

async function handlePreferences(request: IncomingMessage, response: ServerResponse, repository: Dependencies) {
  if (request.method === 'GET') {
    const { theme } = await repository.getPreferences();
    return sendJson(response, 200, { theme });
  }
  if (request.method !== 'POST') reject(405, 'Method not allowed');

  const input = await readJson(request);
  const theme = input && typeof input === 'object' && 'theme' in input ? input.theme : undefined;
  if (theme !== 'system' && theme !== 'dark' && theme !== 'light') reject(400, 'Invalid theme');
  await repository.updatePreferences({ theme });
  sendJson(response, 200, { theme });
}

/** Installs the only HTTP entry point before the hardware server starts listening. */
export function installHttpPolicy(server: Server, policy: RuntimePolicy) {
  const [legacyHandler, ...otherHandlers] = server.listeners('request') as (
    (request: LegacyRequest, response: ServerResponse) => Promise<void> | void
  )[];
  if (!legacyHandler || otherHandlers.length || server.listening) throw new Error('Unexpected hardware server listener');
  server.off('request', legacyHandler);

  server.on('request', async (request, response) => {
    const path = request.url?.split('?', 1)[0] ?? '';
    let operation: ReturnType<typeof hardwareOperation> = null;
    try {
      if (path === '/api/health' && request.method === 'GET') return sendJson(response, 200, { ok: true });
      if (!apiPath.test(path)) reject(404, 'Route not found');
      allowRequest(request, policy);
      if (!['GET', 'HEAD', 'POST'].includes(request.method ?? '')) reject(405, 'Method not allowed');

      if (path === '/api/runtime' && request.method === 'GET') {
        return sendJson(response, 200, {
          mode: policy.mode,
          authRequired: true,
          ...(policy.mode === 'local' ? { setupRequired: await policy.setup.required() } : {}),
          capabilities: { macHostActions: supportsMacHostActions(policy.mode) },
        });
      }
      if (path === '/api/auth/setup' && policy.mode === 'local') return await handleLocalSetup(request, response, policy);
      const headers = authenticationHeaders(request);
      if (authEndpoints.has(path)) return await handleAuthWrite(request, response, path, policy, headers);
      if (path.startsWith('/api/auth/') && (path !== '/api/auth/get-session' || request.method !== 'GET')) {
        reject(404, 'Route not found');
      }
      const session = await policy.auth.session(headers, policy.ownerId);
      if (path === '/api/auth/get-session') return sendJson(response, 200, session);
      if (!session) reject(401, 'Sign in to continue');
      if (path === '/api/store/enable' && !supportsMacHostActions(policy.mode)) {
        reject(403, 'Mac host actions are unavailable in this deployment');
      }

      if (path === '/api/preferences') return await handlePreferences(request, response, policy.repository);

      // The legacy handler only accepts a loopback Host and its matching Origin.
      request.headers.host = `127.0.0.1:${policy.port}`;
      if (request.headers.origin) request.headers.origin = `http://${request.headers.host}`;
      delete request.headers.cookie;
      delete request.headers['x-ultra-craft-proxy'];

      let applicationRequest: LegacyRequest = request;
      if (request.method === 'POST' && path === '/api/workspace/prepare-module') {
        const body = await readBody(request, 4 * 1024 * 1024);
        operation = hardwareOperation(path, parseBody(body));
        applicationRequest = {
          method: request.method, url: request.url, headers: request.headers,
          async *[Symbol.asyncIterator]() { yield body; return undefined; },
        };
      } else if (request.method === 'POST') {
        operation = hardwareOperation(path);
      }
      if (operation) {
        const current = operation;
        const outcome = await policy.repository.withHardwareOperation(current.target, current.kind, () =>
          observeOutcome(response, current, async () => { await legacyHandler.call(server, applicationRequest, response); }), {
          recovery: current.recovery,
          isUncertain: (result, { reconciling }) => !result.finished || result.status >= 500
            || (result.applicationUncertain && (current.kind !== 'device/check' || reconciling))
            || (reconciling && result.status >= 400),
        });
        outcome.flush();
        return;
      }
      await legacyHandler.call(server, applicationRequest, response);
    } catch (error) {
      if (response.headersSent) {
        if (!response.writableEnded) response.destroy();
      } else if (error instanceof BadRequest) {
        request.resume();
        sendJson(response, error.status, { error: error.message });
      } else if (operation) {
        request.resume();
        sendJson(response, 409, { error: 'A hardware operation is active or needs recovery. Review the device before retrying.' });
      } else {
        request.resume();
        sendJson(response, 503, { error: 'The server is unavailable' });
      }
    }
  });
}
