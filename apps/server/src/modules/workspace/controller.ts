import type { FastifyInstance } from 'fastify';
import { domainRoute, workspaceRoute, jsonBody, searchParams, type Services } from '../../route';
import { publicErrors } from './errors';
import { deferredModuleStatus } from './native-workspace.mjs';

const editActions = ['configure-weather', 'add-shortcut-widget', 'add-host-widget', 'configure-host-widget', 'module-actions', 'profile-presentation', 'knob-binding', 'add-integration-widget', 'add-scene-card', 'configure-scene-card', 'sense-profile', 'add-plugin-group', 'plugin-shortcut', 'configure-plugin-widget', 'remove-plugin', 'delete-profile', 'rename-module', 'reorder-modules', 'remove-module', 'add-native', 'configure-native', 'create', 'rename', 'default', 'reorder', 'widget-name', 'remove-widget', 'add-app', 'add-plugin', 'plugin-scale', 'dot-profile', 'reset'];
const operationMethods = {
  'prepare-module': 'modulePreparation', 'refresh-knob-targets': 'refreshKnobTargets',
  'refresh-scene-actions': 'refreshSceneActions', 'refresh-integrations': 'refreshIntegrations',
  'open-app': 'openApp', 'confirm-baseline': 'confirmBaseline', 'save-profile': 'saveProfile', 'save-draft': 'saveDraft',
  deploy: 'deploy', restore: 'restore', 'select-profile': 'selectProfile', 'confirm-module-reload': 'confirmModuleReload',
} as const;

export function registerWorkspaceRoutes(app: FastifyInstance, services: Services) {
  const options = { publicErrors, error: 'Cannot complete the native request. Check the project, device connection, and latest review.' };
  for (const url of ['/api/workspace', '/api/native-project']) {
    workspaceRoute(app, services, { ...options, method: 'GET', url }, async (_request, _reply, context) => {
      if (!context.configured) return { configured: false };
      const view = await context.workspace.review();
      return url === '/api/native-project' && view.configured ? view.project : view;
    });
  }
  workspaceRoute(app, services, { ...options, method: 'GET', url: '/api/workspace/profile-sync' }, (_request, _reply, context) => context.workspace.profileSync());
  workspaceRoute(app, services, { ...options, method: 'GET', url: '/api/workspace/module-preparation' }, (request, _reply, context) => {const id=searchParams(request).get('profileId');return context.workspace.modulePreparation(id===null?undefined:{profileId:Number(id)});});
  domainRoute(app, services, { ...options, method: 'GET', url: '/api/workspace/modules' }, async () => {
    const context = await services.configuration.observeActive();
    return context?.configured ? context.workspace.modules() : deferredModuleStatus;
  });
  workspaceRoute(app, services, { ...options, method: 'GET', url: '/api/workspace/apps' }, async (_request, _reply, context) => ({ apps: await context.workspace.apps() }));
  for (const url of ['/api/workspace/export', '/api/native-project/export']) {
    workspaceRoute(app, services, { ...options, method: 'GET', url }, async (_request, reply, context) => {
      const bytes = await context.workspace.export();
      reply.type('application/octet-stream').header('Content-Disposition', 'attachment; filename="Ultra-Craft.umpf"');
      return bytes;
    });
  }
  workspaceRoute(app, services, { method: 'GET', url: '/api/workspace/preview', errorStatus: 404, error: 'Saved preview unavailable' }, async (request, reply, context) => {
    const query = searchParams(request);
    const bytes = await context.workspace.previewAsset({ kind: query.get('kind'), id: Number(query.get('id')), ...(query.has('profileId')?{profileId:Number(query.get('profileId'))}:{}), buttonId: Number(query.get('buttonId')), pressed: query.get('pressed') === 'true' });
    reply.type('image/png');
    return bytes;
  });
  for (const action of editActions) {
    workspaceRoute(app, services, { ...options, method: 'POST', url: `/api/workspace/${action}`, bodyLimit: action === 'profile-presentation' ? 710_000 : 10_000 }, (request, _reply, context) => context.workspace.edit(action, jsonBody(request)));
  }
  for (const [action, method] of Object.entries(operationMethods)) {
    workspaceRoute(app, services, { ...options, method: 'POST', url: `/api/workspace/${action}`, bodyLimit: action === 'prepare-module' ? 4 * 1024 * 1024 : 10_000 }, (request, _reply, context) => context.workspace[method](jsonBody(request)));
  }
}
