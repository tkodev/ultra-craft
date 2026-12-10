import type { FastifyInstance } from 'fastify';
import { workspaceRoute, jsonBody, type Services } from '../../route';

const actions = ['refresh-devices', 'refresh-actions', 'refresh-apps', 'add', 'update', 'rename', 'toggle', 'remove', 'reorder', 'confirm-baseline', 'deploy', 'restore', 'verify'] as const;
const publicErrors = new Set(['Refresh eligible CoreBAR apps before configuring this trigger', 'An app trigger is no longer available on CoreBAR', 'App trigger metadata unavailable', 'Automation triggers must be distinct', 'Provide 1 to 20 automation triggers', 'CoreBAR brightness and volume must be 1 to 100 percent', 'Automation source and destination profiles must differ', 'Automation changed. Review the latest state first', 'Verify or restore the pending automation change before continuing', 'Confirm replacing all automation with an empty rule list', 'Save referenced profiles and modules to CoreBAR before applying these rules']);

export function registerAutomationRoutes(app: FastifyInstance, services: Services) {
  const options = { bodyLimit: 32_000, publicErrors, error: 'Cannot complete automation request. Review the current configuration, confirmations and recovery status.' };
  workspaceRoute(app, services, { ...options, method: 'GET', url: '/api/automation' }, (_request, _reply, context) => context.configured ? context.workspace.automation() : { configured: false });
  for (const action of actions) workspaceRoute(app, services, { ...options, method: 'POST', url: `/api/automation/${action}` }, (request, _reply, context) => context.workspace.automation(action, jsonBody(request)));
}
