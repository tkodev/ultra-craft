import type { FastifyInstance } from 'fastify';
import { domainRoute, jsonBody, type Services } from '../../route';

export function registerConnectionRoutes(app: FastifyInstance, services: Services) {
  const options = { bodyLimit: 32_000, error: 'Cannot save or verify this connection. Check its address, credentials, and TLS trust.' };
  const { connections } = services;
  domainRoute(app, services, { ...options, method: 'GET', url: '/api/connections' }, () => connections.settings());
  domainRoute(app, services, { ...options, method: 'POST', url: '/api/connections/truenas' }, request => connections.update(jsonBody(request)));
  domainRoute(app, services, { method: 'GET', url: '/api/metrics' }, () => ({ sources: connections.metrics() }));
}
