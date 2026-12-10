import type { FastifyInstance } from 'fastify';
import { workspaceRoute, jsonBody, type Services } from '../../route';

export function registerSettingsRoutes(app: FastifyInstance, services: Services) {
  const options = { error: 'Settings operation failed. Refresh the current values, check the device, and review recovery status before retrying.' };
  workspaceRoute(app, services, { ...options, method: 'GET', url: '/api/settings' }, (_request, _reply, context) => context.hardwareConfigured ? context.hardware.review() : { configured: false });
  for (const action of ['restart', 'screensaver', 'restore-screensaver', 'sensitivity', 'restore-sensitivity']) {
    workspaceRoute(app, services, { ...options, method: 'POST', url: `/api/settings/${action}` }, (request, _reply, context) => context.hardware.change(action, jsonBody(request)));
  }
}
