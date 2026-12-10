import type { FastifyInstance, FastifyReply, FastifyRequest, HTTPMethods } from 'fastify';
import type { createServices } from './services';
import type { createNativeWorkspace } from './modules/workspace/native-workspace.mjs';
import type { createStore } from './modules/marketplace/store.mjs';
import type { createHardwareSettings } from './modules/settings/hardware-settings.mjs';
import { executeDomainRoute } from './http';

export type Services = ReturnType<typeof createServices>;
export type WorkspaceContext = {
  configured: boolean;
  hardwareConfigured: boolean;
  workspace: ReturnType<typeof createNativeWorkspace>;
  store: ReturnType<typeof createStore>;
  hardware: ReturnType<typeof createHardwareSettings>;
};
export type ConfigurationApi = {
  view(): Promise<unknown>;
  prepare(bytes: Buffer): Promise<unknown>;
  rename(input: Record<string, unknown>): Promise<unknown>;
  activate(input: Record<string, unknown>): Promise<unknown>;
};
export type RouteHandler = (request: FastifyRequest, reply: FastifyReply, context: WorkspaceContext, configuration: ConfigurationApi) => unknown | Promise<unknown>;

type RouteOptions = {
  method: HTTPMethods | HTTPMethods[];
  url: string;
  bodyLimit?: number;
  error?: string;
  publicErrors?: ReadonlySet<string>;
  errorStatus?: number;
};

const configurationBusy = 'Configuration is busy or unavailable. Retry after the current operation finishes.';

function handleRoute(request: FastifyRequest, reply: FastifyReply, options: RouteOptions, handler: () => unknown | Promise<unknown>) {
  return executeDomainRoute(request, reply, async () => {
    try { return await handler(); }
    catch (error) {
      reply.code(options.errorStatus ?? 400);
      const message = error instanceof Error ? error.message : '';
      return { error: options.publicErrors?.has(message) ? message : options.error ?? 'Cannot complete this request. Review the current state before retrying.' };
    }
  });
}

/** Holds the durable hardware lease until the controller returns its result. */
export function domainRoute(app: FastifyInstance, _services: Services, options: RouteOptions, handler: (request: FastifyRequest, reply: FastifyReply) => unknown | Promise<unknown>) {
  app.route({
    method: options.method,
    url: options.url,
    bodyLimit: options.bodyLimit ?? 10_000,
    handler: (request, reply) => handleRoute(request, reply, options, () => handler(request, reply)),
  });
}

/** Serializes configuration selection and its dependent workflows. */
export function workspaceRoute(app: FastifyInstance, services: Services, options: RouteOptions, handler: RouteHandler) {
  type Reservation = { context: WorkspaceContext; api: ConfigurationApi; release(): void; running: boolean };
  const reservations = new WeakMap<FastifyRequest, Reservation>();
  function releasePending(request: FastifyRequest) {
    const reservation = reservations.get(request);
    if (!reservation || reservation.running) return;
    reservations.delete(request);
    reservation.release();
  }

  app.route({
    method: options.method,
    url: options.url,
    bodyLimit: options.bodyLimit ?? 10_000,
    async onRequest(request, reply) {
      // Reserve configuration before buffering uploads, after the app's access checks.
      try {
        const lease = await services.configuration.acquire();
        reservations.set(request, { ...lease, running: false });
        reply.raw.once('close', () => releasePending(request));
        if (reply.raw.destroyed) releasePending(request);
      } catch {
        return reply.code(409).send({ error: configurationBusy });
      }
    },
    async onError(request) {
      releasePending(request);
    },
    async handler(request, reply) {
      const reservation = reservations.get(request);
      if (!reservation) return reply.code(409).send({ error: configurationBusy });
      reservation.running = true;
      try {
        return await handleRoute(request, reply, options, () => handler(request, reply, reservation.context, reservation.api));
      } finally {
        reservations.delete(request);
        reservation.release();
      }
    },
  });
}

export function jsonBody(request: FastifyRequest): Record<string, unknown> {
  const bytes = request.body;
  if (!Buffer.isBuffer(bytes)) throw new Error('Invalid JSON request');
  const value: unknown = JSON.parse(bytes.toString('utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid JSON request');
  return value as Record<string, unknown>;
}

export function searchParams(request: FastifyRequest) {
  return new URL(request.url, 'http://localhost').searchParams;
}
