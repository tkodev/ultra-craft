import { timingSafeEqual } from 'node:crypto';
import { OwnerSetupError, type createOwnerAuth } from '@ultra-craft/auth';
import type { createRepository } from '@ultra-craft/database';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { supportsMacHostActions, type ServerConfig } from './config';
import { hardwareOperation, requiresRecovery } from './hardware-operation';

type Repository = ReturnType<typeof createRepository>;
type Dependencies = Pick<Repository, 'getPreferences' | 'updatePreferences' | 'withHardwareOperation'>;
type Auth = ReturnType<typeof createOwnerAuth>;
export type RuntimePolicy = ((Extract<ServerConfig, { mode: 'local' }> & {
  setup: { required(): Promise<boolean>; provision(email: string, password: string): Promise<void> };
}) | Extract<ServerConfig, { mode: 'docker' }>) & {
  ownerId: string;
  auth: Auth;
  repository: Dependencies;
};

const apiPath = /^\/api(?:\/[a-z0-9-]+)+$/;
const setupPath = '/api/auth/setup';
const signInPath = '/api/auth/sign-in/email';
const signOutPath = '/api/auth/sign-out';
const sessionPath = '/api/auth/get-session';
const prepareModulePath = '/api/workspace/prepare-module';
const policyKey = Symbol('httpPolicy');

class BadRequest extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function sendError(reply: FastifyReply, status: number, error: string) {
  return reply.code(status).header('Cache-Control', 'no-store').send({ error });
}

function handlePolicyError(error: unknown, _request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof BadRequest) return sendError(reply, error.status, error.message);
  const code = error instanceof Error && 'code' in error ? error.code : undefined;
  if (code === 'FST_ERR_CTP_BODY_TOO_LARGE') return sendError(reply, 413, 'Request too large');
  if (code === 'FST_ERR_CTP_INVALID_CONTENT_LENGTH' || code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE') {
    return sendError(reply, 400, 'Invalid JSON request');
  }
  return sendError(reply, 503, 'The server is unavailable');
}

function matchesSecret(actual: string | string[] | undefined, secret: string) {
  if (typeof actual !== 'string' || actual.length !== secret.length) return false;
  const candidate = Buffer.from(actual);
  const expected = Buffer.from(secret);
  return candidate.byteLength === expected.byteLength && timingSafeEqual(candidate, expected);
}

function allowRequest(request: FastifyRequest, policy: RuntimePolicy) {
  if (request.headers.host !== policy.origin.host
    || (policy.mode === 'docker' && !matchesSecret(request.headers['x-ultra-craft-proxy'], policy.proxySecret))) {
    throw new BadRequest(403, 'Request is outside the configured ingress');
  }

  const readOnly = request.method === 'GET' || request.method === 'HEAD';
  const site = request.headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin' && !(readOnly && site === 'none')) {
    throw new BadRequest(403, 'Same-origin access only');
  }

  if ((!readOnly || request.headers.origin !== undefined) && request.headers.origin !== policy.origin.origin) {
    throw new BadRequest(403, 'Same-origin access only');
  }
}

function authenticationHeaders(request: FastifyRequest) {
  // A single-owner installation shares one login throttle across all clients.
  const headers = new Headers({ 'x-ultra-craft-auth-ip': '127.0.0.1' });
  for (const key of ['cookie', 'origin', 'sec-fetch-site', 'user-agent']) {
    const value = request.headers[key];
    if (typeof value === 'string') headers.set(key, value);
  }
  return headers;
}

function parseBody(body: unknown): unknown {
  try {
    return JSON.parse(Buffer.isBuffer(body) ? body.toString('utf8') : '');
  } catch {
    throw new BadRequest(400, 'Invalid JSON request');
  }
}

function readCredentials(request: FastifyRequest) {
  const input = parseBody(request.body);
  if (!input || typeof input !== 'object' || !('email' in input) || typeof input.email !== 'string'
    || !('password' in input) || typeof input.password !== 'string') {
    throw new BadRequest(400, 'Enter email and password');
  }
  return { email: input.email, password: input.password };
}

async function authorize(request: FastifyRequest, path: string, policy: RuntimePolicy) {
  if (path === '/api/health' && request.method === 'GET') return;
  if (!apiPath.test(path)) throw new BadRequest(404, 'Route not found');
  allowRequest(request, policy);
  if (!['GET', 'HEAD', 'POST'].includes(request.method)) throw new BadRequest(405, 'Method not allowed');

  if (path === '/api/runtime' && request.method === 'GET') return;
  if (path === setupPath && policy.mode === 'local') {
    if (request.method !== 'POST') throw new BadRequest(405, 'Method not allowed');
    if (!await policy.setup.required()) throw new BadRequest(409, 'Owner has already been provisioned');
    return;
  }
  if (path === signInPath || path === signOutPath) {
    if (request.method !== 'POST') throw new BadRequest(405, 'Method not allowed');
    return;
  }
  if (path === sessionPath && request.method === 'GET') return;
  if (path.startsWith('/api/auth/')) throw new BadRequest(404, 'Route not found');
  if (!await policy.auth.session(authenticationHeaders(request), policy.ownerId)) {
    throw new BadRequest(401, 'Sign in to continue');
  }
  if (path === '/api/store/enable' && !supportsMacHostActions(policy.mode)) {
    throw new BadRequest(403, 'Mac host actions are unavailable in this deployment');
  }
  if (path === '/api/preferences' && request.method === 'HEAD') {
    throw new BadRequest(405, 'Method not allowed');
  }

  delete request.raw.headers.cookie;
  delete request.raw.headers['x-ultra-craft-proxy'];
}

async function handleAuthWrite(request: FastifyRequest, reply: FastifyReply, path: string, policy: RuntimePolicy) {
  const headers = authenticationHeaders(request);
  headers.set('content-type', 'application/json');
  const signingIn = path === signInPath;
  const body = signingIn ? JSON.stringify(readCredentials(request)) : '{}';
  const result = await policy.auth.handle(new Request(policy.origin.origin + path, { method: 'POST', headers, body }));
  const resultBody = await result.json();
  if (result.ok && signingIn && resultBody?.user?.id !== policy.ownerId) {
    throw new BadRequest(401, 'Invalid email or password');
  }

  const cookies = result.headers.getSetCookie();
  if (cookies.length) reply.header('Set-Cookie', cookies);
  const retryAfter = result.headers.get('retry-after') ?? result.headers.get('x-retry-after');
  if (retryAfter) reply.header('Retry-After', retryAfter);
  reply.code(result.status);
  return result.ok ? { ok: true } : resultBody;
}

export function hasHttpPolicy(app: FastifyInstance) {
  return app.hasDecorator(policyKey);
}

/** Registers the owner and ingress policy before the app starts. */
export function installHttpPolicy(app: FastifyInstance, policy: RuntimePolicy) {
  app.decorate<RuntimePolicy>(policyKey, policy);
  const policyRead = { exposeHeadRoute: false, errorHandler: handlePolicyError };
  const policyWrite = { bodyLimit: 10_000, errorHandler: handlePolicyError };
  app.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    try {
      await authorize(request, request.url.split('?', 1)[0], policy);
    } catch (error) {
      return handlePolicyError(error, request, reply);
    }
  });

  app.get('/api/health', policyRead, async () => ({ ok: true }));
  app.get('/api/runtime', policyRead, async () => ({
    mode: policy.mode,
    authRequired: true,
    ...(policy.mode === 'local' ? { setupRequired: await policy.setup.required() } : {}),
    capabilities: { macHostActions: supportsMacHostActions(policy.mode) },
  }));

  if (policy.mode === 'local') {
    app.post(setupPath, policyWrite, async (request) => {
      const { email, password } = readCredentials(request);
      try {
        await policy.setup.provision(email, password);
      } catch (error) {
        if (error instanceof OwnerSetupError) {
          throw new BadRequest(error.kind === 'conflict' ? 409 : 400, error.message);
        }
        throw error;
      }
      return { ok: true };
    });
  }
  app.post(signInPath, policyWrite, (request, reply) => handleAuthWrite(request, reply, signInPath, policy));
  app.post(signOutPath, policyWrite, (request, reply) => handleAuthWrite(request, reply, signOutPath, policy));
  app.get(sessionPath, policyRead, (request) => policy.auth.session(authenticationHeaders(request), policy.ownerId));

  app.get('/api/preferences', policyRead, async () => {
    const { theme } = await policy.repository.getPreferences();
    return { theme };
  });
  app.post('/api/preferences', policyWrite, async (request) => {
    const input = parseBody(request.body);
    const theme = input && typeof input === 'object' && 'theme' in input ? input.theme : undefined;
    if (theme !== 'system' && theme !== 'dark' && theme !== 'light') throw new BadRequest(400, 'Invalid theme');
    await policy.repository.updatePreferences({ theme });
    return { theme };
  });
}

/** Completes the durable lease before Fastify sends a hardware operation's result. */
export async function executeDomainRoute(request: FastifyRequest, reply: FastifyReply, run: () => Promise<unknown>) {
  if (request.method !== 'POST' || !hasHttpPolicy(request.server)) return run();
  const policy = request.server.getDecorator<RuntimePolicy>(policyKey);

  const path = request.url.split('?', 1)[0];
  let input: unknown;
  if (path === prepareModulePath) {
    try {
      input = parseBody(request.body);
    } catch (error) {
      return handlePolicyError(error, request, reply);
    }
  }
  const operation = hardwareOperation(path, input);
  if (!operation) return run();

  try {
    return await policy.repository.withHardwareOperation(operation.target, operation.kind, run, {
      recovery: operation.recovery,
      isUncertain: (payload, { reconciling }) => reply.statusCode >= 500
        || (requiresRecovery(operation.kind, payload) && (operation.kind !== 'device/check' || reconciling))
        || (reconciling && reply.statusCode >= 400),
    });
  } catch {
    return sendError(reply, 409, 'A hardware operation is active or needs recovery. Review the device before retrying.');
  }
}
