import type { FastifyInstance } from 'fastify';
import { configurationLimit } from './configuration.mjs';
import { workspaceRoute, jsonBody, type Services } from '../../route';

export function registerConfigurationRoutes(app: FastifyInstance, services: Services) {
  workspaceRoute(app, services, {
    method: 'POST', url: '/api/configuration/rename', error: 'Could not rename the workspace. Try again.',
    publicErrors: new Set(['Workspace changed. Close and reopen Rename workspace.', 'Enter a workspace name of 1 to 100 characters.', 'Workspace no longer exists. Refresh Settings.']),
  }, (request, _reply, _context, api) => api.rename(jsonBody(request)));
  const options = { error: 'Cannot import or switch configuration. Use a closed .umpf export under 20 MB, stop Mac actions and metrics, wait for installs, resolve recovery, and review the file again.' };
  workspaceRoute(app, services, { ...options, method: 'GET', url: '/api/configuration' }, (_request, _reply, _context, api) => api.view());
  workspaceRoute(app, services, { ...options, method: 'POST', url: '/api/configuration/preview', bodyLimit: configurationLimit }, (request, _reply, _context, api) => {
    if (!Buffer.isBuffer(request.body)) throw new Error('Invalid configuration bytes');
    return api.prepare(request.body);
  });
  workspaceRoute(app, services, { ...options, method: 'POST', url: '/api/configuration/activate' }, (request, _reply, _context, api) => api.activate(jsonBody(request)));
}
