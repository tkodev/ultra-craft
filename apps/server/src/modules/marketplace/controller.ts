import type { FastifyInstance } from 'fastify';
import { domainRoute, workspaceRoute, jsonBody, searchParams, type Services } from '../../route';
import { publicErrors } from './errors';

export function registerMarketplaceRoutes(app: FastifyInstance, services: Services) {
  domainRoute(app, services, { method: 'GET', url: '/api/marketplace/media', errorStatus: 404, error: 'Catalog image unavailable' }, async (request, reply) => {
    const params = searchParams(request), index = params.get('index');
    if (!index || !/^[0-6]$/.test(index)) throw new Error('Invalid image index');
    const bytes = await services.marketplace.media({ kind: params.get('kind'), id: params.get('id'), sha256: params.get('sha256'), index: Number(index) });
    return reply.type('image/png'), bytes;
  });
  const options = { publicErrors, error: 'Store operation failed. Refresh the catalog/status, check the device, and retry explicitly.' };
  workspaceRoute(app, services, { ...options, method: 'GET', url: '/api/store/status' }, (_request, _reply, context) => context.store.status());
  workspaceRoute(app, services, { ...options, method: 'GET', url: '/api/store/catalog' }, (request, _reply, context) => {
    const params = searchParams(request);
    return context.store.list(params.get('kind'), Number(params.get('page') || 1), params.get('keyword') || '');
  });
  for (const action of ['download', 'install', 'uninstall', 'inspect', 'register', 'enable', 'enable-metrics'] as const) {
    workspaceRoute(app, services, { ...options, method: 'POST', url: `/api/store/${action}` }, (request, _reply, context) => context.store[action](jsonBody(request)));
  }
}
