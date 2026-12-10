import type { FastifyInstance } from 'fastify';
import { captureDeviceScreen } from './device-screen.mjs';
import { domainRoute, jsonBody, searchParams, type Services } from '../../route';

export function registerDeviceRoutes(app: FastifyInstance, services: Services, capture: (host: string) => Promise<Buffer> = captureDeviceScreen) {
  const { corebar } = services;
  domainRoute(app, services, { method: 'GET', url: '/api/device/status', errorStatus: 500, error: 'Cannot read local CoreBAR state' }, () => corebar.status());
  domainRoute(app, services, { method: 'GET', url: '/api/device/catalog', errorStatus: 502, error: 'Cannot read the paired CoreBAR widget catalog' }, async request => ({ items: await corebar.catalog(searchParams(request).get('parent')) }));
  domainRoute(app, services, { method: 'POST', url: '/api/device/pair', errorStatus: 502, error: 'Pairing failed. Confirm on CoreBAR within ten seconds and check its connection.' }, () => corebar.pair());
  for (const action of ['discover', 'address', 'check'] as const) {
    domainRoute(app, services, { method: 'POST', url: `/api/device/${action}`, bodyLimit: 1000, error: 'Cannot complete the CoreBAR request. Check the address and wait for any active operation to finish.' }, request => {
      if (action === 'address') return corebar.setHost(jsonBody(request).host);
      return corebar[action]();
    });
  }
  domainRoute(app, services, { method: 'POST', url: '/api/device/screen', errorStatus: 503, error: 'Screen capture unavailable. Wireless ADB must already be enabled and connected. No debugging settings were changed.' }, async (_request, reply) => {
    const status = await corebar.status();
    if (!status.paired) throw new Error('Pair CoreBAR first');
    const bytes = await capture(status.host);
    reply.type('image/png').header('X-Captured-At', new Date().toISOString());
    return bytes;
  });
}
