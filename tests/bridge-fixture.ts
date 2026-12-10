import type { Page } from '@playwright/test';
import {
  configurationSchema,
  deviceStatusSchema,
  workspaceSchema,
  type ConfiguredWorkspace,
  type Profile,
} from '../packages/api/src/index';

export const initialRevision = 'fixture-workspace-revision';
export const staleRevisionMessage = 'Project changed. Refresh before editing';
export const deploymentFailure = 'Deployment and recovery could not be verified. Reconnect CoreBAR and restore the last applied profiles.';

const profiles: Profile[] = [
  {
    id: 1,
    name: 'Studio',
    preferred: true,
    showName: false,
    hasIcon: false,
    widgets: [{
      id: 11, name: 'Studio clock', kind: 'clock', nativeType: 'TIME', order: 0,
      removable: true, editableName: true,
    }],
  },
  {
    id: 2,
    name: 'Workshop',
    preferred: false,
    showName: false,
    hasIcon: false,
    widgets: [{
      id: 21, name: 'Workshop timer', kind: 'timer', nativeType: 'TIMER', order: 0,
      removable: true, editableName: true,
    }],
  },
];

function createWorkspace(overrides: Partial<ConfiguredWorkspace>): ConfiguredWorkspace {
  const project = { format: 'umpf-sqlite', profiles, moduleCount: 0 } as const;
  const modules = { profiles: profiles.map(({ id, name }) => ({ id, name })), modules: [] };
  const collections = { catalog: [], widgets: [] };
  const result = workspaceSchema.parse({
    configured: true,
    project,
    appliedProject: project,
    revision: initialRevision,
    baselineHash: 'fixture-baseline-hash',
    dirty: false,
    authorityConfirmed: true,
    sourceChanged: false,
    phase: 'ready',
    lastResult: null,
    recoveryAvailable: true,
    moduleReloadRequired: false,
    modules,
    appliedModules: modules,
    automation: { phase: 'ready', dirty: false, authorityConfirmed: true },
    layout: [
      { profileId: 1, usedSlots: 2, capacity: 5, unknownSize: false, canAdd: true },
      { profileId: 2, usedSlots: 1, capacity: 5, unknownSize: false, canAdd: true },
    ],
    widgetCatalog: [
      { type: 'TIME', name: 'Clock', slots: 2, fields: [] },
      { type: 'TIMER', name: 'Timer', slots: 1, fields: [] },
    ],
    profileDeletion: [],
    vivoLocal: { pending: false, modules: [], applyAvailable: false, reason: null },
    gatewayLocal: { pending: false, modules: [], deploymentAvailable: false, reason: null },
    vivoDeployment: null,
    assetCleanup: { pending: 0 },
    lastFailure: null,
    weather: { available: false, localOnly: true, deviceStatus: 'not-verified', applyAvailable: false, reason: '' },
    pluginShortcuts: collections,
    appliedPluginShortcuts: collections,
    pluginGroups: collections,
    appliedPluginGroups: collections,
    knobTargets: { loaded: false, targets: [] },
    hostWidgets: collections,
    appliedHostWidgets: collections,
    moduleActions: [],
    appliedModuleActions: [],
    sceneCards: { actions: [], widgets: [], appsLoaded: false },
    appliedSceneCards: { actions: [], widgets: [] },
    integrationCatalog: { available: false, fetchedAt: null, entities: [] },
    integrationWidgets: [],
    ...overrides,
  });

  if (!result.configured) throw new Error('This fixture requires a configured workspace');
  return result;
}

const device = deviceStatusSchema.parse({
  configured: true,
  host: '192.0.2.8',
  paired: true,
  pairing: false,
  state: 'authenticated',
  checkedAt: '2026-01-01T00:00:00.000Z',
  version: '1.0.0',
});

type Scenario = {
  workspace?: Partial<ConfiguredWorkspace>;
  renameConflict?: boolean;
  unverifiedDeployment?: boolean;
};

export async function mockBridge(page: Page, scenario: Scenario = {}) {
  let workspace = createWorkspace(scenario.workspace ?? {});
  const writes: { path: string; method: string; body: unknown }[] = [];
  const unexpected: string[] = [];

  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/runtime') return route.fulfill({ json: { mode: 'local', authRequired: false } });
    if (path === '/api/preferences') return route.fulfill({ json: { theme: 'dark' } });
    const method = request.method();

    if (method === 'GET') {
      if (path === '/api/workspace') return route.fulfill({ json: workspace });
      if (path === '/api/workspace/modules') return route.fulfill({ json: workspace.modules });
      if (path === '/api/workspace/profile-sync') return route.fulfill({ json: {
        revision: workspace.revision, deviceRevision: 'fixture-device-profiles', checkedAt: '2026-12-10T15:00:00.000Z',
        profiles: workspace.appliedProject.profiles.map(({ id, name }) => ({ id: `profile_${id}`, name })),
        activeProfileId: `profile_${workspace.appliedProfileId ?? workspace.appliedProject.profiles.find((profile) => profile.preferred)?.id}`,
        changes: [],
      } });
      if (path === '/api/device/status') return route.fulfill({ json: device });
      if (path === '/api/configuration') {
        return route.fulfill({ json: configurationSchema.parse({
          configured: true,
          revision: 'fixture-configuration-revision',
          workspaceRevision: workspace.revision,
          active: 'sample-config',
          records: [{ id: 'sample-config', label: 'Sample configuration' }],
          dirty: workspace.dirty,
        }) });
      }
    } else {
      const body: unknown = request.postDataJSON();
      writes.push({ path, method, body });

      if (path === '/api/workspace/save-draft') return route.fulfill({ json: workspace });
      if (path === '/api/workspace/save-profile') {
        workspace = createWorkspace({ ...workspace, lastResult: 'Profile saved to CoreBAR.' });
        return route.fulfill({ json: workspace });
      }
      if (path === '/api/workspace/confirm-baseline') {
        workspace = createWorkspace({ ...workspace, authorityConfirmed: true });
        return route.fulfill({ json: workspace });
      }
      if (path === '/api/workspace/reorder') {
        const input = body as { profileId: number; ids: number[] };
        workspace = createWorkspace({ ...workspace, revision: 'reordered-revision', dirty: true,
          project: { ...workspace.project, profiles: workspace.project.profiles.map(profile => profile.id !== input.profileId ? profile : {
            ...profile, widgets: input.ids.map((id, order) => ({ ...profile.widgets.find(widget => widget.id === id)!, order })),
          }) },
        });
        return route.fulfill({ json: workspace });
      }
      if (path === '/api/workspace/profile-presentation') {
        const input = body as { id: number; iconPng?: string; clearIcon?: boolean };
        workspace = createWorkspace({ ...workspace, revision: 'presentation-revision', dirty: true, project: { ...workspace.project, profiles: workspace.project.profiles.map((p) => p.id === input.id ? { ...p, hasIcon: input.clearIcon ? false : Boolean(input.iconPng) || p.hasIcon } : p) } });
        return route.fulfill({ json: workspace });
      }
      if (path === '/api/workspace/select-profile') return route.fulfill({ json: { ...workspace, lastResult: 'Profile switch acknowledged by CoreBAR.' } });
      if (path === '/api/workspace/restore') {
        workspace = createWorkspace({ ...workspace, phase: 'ready', lastFailure: null, dirty: false, lastResult: 'Last applied configuration restored.' });
        return route.fulfill({ json: workspace });
      }
      if (method === 'POST' && path === '/api/workspace/rename') {
        if (scenario.renameConflict) {
          return route.fulfill({ status: 409, json: { error: staleRevisionMessage } });
        }
        const draft = body as { id: number; name: string };
        workspace = createWorkspace({
          ...workspace,
          project: {
            ...workspace.project,
            profiles: workspace.project.profiles.map(profile => profile.id === draft.id ? { ...profile, name: draft.name } : profile),
          },
          revision: 'fixture-renamed-revision',
          dirty: true,
        });
        return route.fulfill({ json: workspace });
      }

      if (method === 'POST' && path === '/api/workspace/deploy' && scenario.unverifiedDeployment) {
        workspace = createWorkspace({
          ...workspace,
          phase: 'recovery-required',
          lastResult: deploymentFailure,
          lastFailure: {
            deployment: { stage: 'profile-write', reason: 'Profile write was not acknowledged.' },
            recovery: { stage: 'profile-readback', reason: 'Profile labels could not be verified.' },
          },
        });
        return route.fulfill({ json: workspace });
      }
    }

    if (method === 'POST' && path === '/api/workspace/deploy') {
      workspace = createWorkspace({ ...workspace, dirty: false, appliedProject: workspace.project, lastResult: 'Configuration applied.' });
      return route.fulfill({ json: workspace });
    }

    unexpected.push(`${method} ${path}`);
    return route.fulfill({ status: 500, json: { error: 'Unexpected request in the bridge fixture.' } });
  });

  return { writes, unexpected, get workspace() { return workspace; } };
}
