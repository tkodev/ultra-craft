import { request as requestHttp, type ClientRequest, type IncomingMessage, type RequestOptions } from 'node:http';
import { Readable } from 'node:stream';

const defaultPort = '3141';
const loopbackHost = /^(localhost|127\.0\.0\.1|\[::1\])(?::([1-9]\d{0,4}))?$/;
const apiPath = /^\/api(?:\/[a-z0-9-]+)+$/;
const headersToForward = [
  'allow',
  'content-disposition',
  'content-encoding',
  'content-length',
  'content-security-policy',
  'content-type',
  'retry-after',
  'x-captured-at',
];
const authCookiePaths = new Set(['/api/auth/sign-in/email', '/api/auth/sign-out']);
type Destination = {
  port: number;
  hostname: '127.0.0.1' | 'server';
  origin: URL;
  secret?: string;
};
type Transport = (options: RequestOptions, respond: (incoming: IncomingMessage) => void) => ClientRequest;

class BodyTooLarge extends Error {}

function proxyError(status: number, error: string) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

function permitsRequest(request: Request, destination: Destination) {
  const host = request.headers.get('host') ?? '';
  if (host !== destination.origin.host) return false;

  const canNavigate = request.method === 'GET' || request.method === 'HEAD';
  const site = request.headers.get('sec-fetch-site');
  if (site !== null && site !== 'same-origin' && !(canNavigate && site === 'none')) return false;

  const origin = request.headers.get('origin');
  return origin === null ? canNavigate : origin === destination.origin.origin;
}

function bodyLimit(pathname: string) {
  switch (pathname) {
    case '/api/configuration/preview': return 20 * 1024 * 1024;
    case '/api/workspace/prepare-module': return 4 * 1024 * 1024;
    case '/api/workspace/profile-presentation': return 710_000;
    case '/api/device/address': return 1_000;
  }

  const area = pathname.split('/')[2];
  return area === 'automation' || area === 'connections' ? 32_000 : 10_000;
}

async function readBody(body: ReadableStream<Uint8Array>, limit: number, signal: AbortSignal) {
  signal.throwIfAborted();
  const reader = body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });

  try {
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) return Buffer.concat(chunks, size);

      size += value.byteLength;
      if (size > limit) {
        cancel();
        throw new BodyTooLarge();
      }
      chunks.push(value);
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

function bridgeResponse(incoming: IncomingMessage, method: string, authCookies: boolean) {
  const status = incoming.statusCode ?? 502;
  const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  for (const name of headersToForward) {
    const value = incoming.headers[name];
    if (typeof value === 'string') headers.set(name, value);
  }
  if (authCookies) for (const cookie of incoming.headers['set-cookie'] ?? []) headers.append('set-cookie', cookie);

  if (method === 'HEAD' || status === 204 || status === 205 || status === 304) {
    incoming.resume();
    return new Response(null, { status, headers });
  }

  const body = Readable.toWeb(incoming, {
    strategy: { highWaterMark: incoming.readableHighWaterMark, size: (chunk: Uint8Array) => chunk.byteLength },
  });
  // Node and the DOM library type the same Web stream differently.
  return new Response(body as unknown as ReadableStream<Uint8Array>, { status, headers });
}

function forward(
  request: Request, destination: Destination, pathname: string, search: string, signal: AbortSignal,
  transport: Transport, body?: Buffer,
) {
  const headers: Record<string, string> = {};
  for (const name of ['accept', 'content-type', 'sec-fetch-site', 'user-agent']) {
    const value = request.headers.get(name);
    if (value !== null) headers[name] = value;
  }
  headers.host = destination.origin.host;
  if (destination.secret) headers['x-ultra-craft-proxy'] = destination.secret;
  const cookie = request.headers.get('cookie');
  if (cookie !== null) headers.cookie = cookie;
  if (request.headers.has('origin')) headers.origin = destination.origin.origin;
  if (body) headers['content-length'] = String(body.byteLength);

  return new Promise<Response>((resolve, reject) => {
    const upstream = transport({
      hostname: destination.hostname, port: destination.port, path: pathname + search,
      method: request.method, headers, signal, agent: false,
    }, (incoming) => {
      try {
        resolve(bridgeResponse(incoming, request.method,
          authCookiePaths.has(pathname)));
      } catch (error) {
        incoming.destroy();
        reject(error);
      }
    });
    upstream.on('error', reject);
    upstream.end(body);
  });
}

/** Proxies a same-origin API request to the configured deployment's fixed backend. */
export async function proxyBridge(
  request: Request, env: Readonly<Record<string, string | undefined>> = process.env,
  transport: Transport = requestHttp,
): Promise<Response> {
  if (!['GET', 'HEAD', 'POST'].includes(request.method)) return proxyError(405, 'Method not allowed');

  const { pathname, search, port: webPort } = new URL(request.url);
  if (!apiPath.test(pathname)) return proxyError(404, 'API path not found');

  const mode = env.ULTRA_CRAFT_MODE ?? 'local';
  const port = env.ULTRA_CRAFT_BRIDGE_PORT ?? defaultPort;
  if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535) return proxyError(503, 'Bridge is unavailable');

  let destination: Destination;
  if (mode === 'docker') {
    const origin = URL.parse(env.ULTRA_CRAFT_PUBLIC_ORIGIN ?? '');
    const secret = env.ULTRA_CRAFT_PROXY_SECRET ?? '';
    if (!origin || origin.protocol !== 'https:' || origin.origin !== env.ULTRA_CRAFT_PUBLIC_ORIGIN
      || !/^[A-Za-z0-9+/=_-]{32,256}$/.test(secret)) return proxyError(503, 'Bridge is unavailable');
    destination = { hostname: 'server', port: Number(port), origin, secret };
  } else if (mode === 'local' && port !== webPort) {
    const originText = env.ULTRA_CRAFT_PUBLIC_ORIGIN ?? 'http://127.0.0.1:3140';
    const origin = URL.parse(originText);
    if (!origin || !['http:', 'https:'].includes(origin.protocol) || origin.origin !== originText
      || !loopbackHost.test(origin.host)) return proxyError(503, 'Bridge is unavailable');
    destination = { hostname: '127.0.0.1', port: Number(port), origin };
  } else {
    return proxyError(503, 'Bridge is unavailable');
  }
  if (!permitsRequest(request, destination)) return proxyError(403, 'Same-origin access only');

  let body: Buffer | undefined;
  if (request.body) {
    const limit = bodyLimit(pathname);
    if (Number(request.headers.get('content-length')) > limit) {
      void request.body.cancel().catch(() => {});
      return proxyError(413, 'Request too large');
    }

    const timeout = AbortSignal.timeout(30_000);
    try {
      body = await readBody(request.body, limit, AbortSignal.any([request.signal, timeout]));
    } catch (error) {
      if (error instanceof BodyTooLarge) return proxyError(413, 'Request too large');
      if (timeout.aborted) return proxyError(408, 'Request body timed out');
      return proxyError(400, 'Cannot read request body');
    }
  }

  const mutation = request.method === 'POST';
  const timeout = AbortSignal.timeout(mutation ? 300_000 : 30_000);
  try {
    return await forward(request, destination, pathname, search, AbortSignal.any([request.signal, timeout]), transport, body);
  } catch {
    const status = timeout.aborted ? 504 : 502;
    const message = timeout.aborted ? 'Bridge request timed out' : 'Bridge response is unavailable';
    return proxyError(status, mutation ? `${message}. Refresh the current state before retrying.` : message);
  }
}
