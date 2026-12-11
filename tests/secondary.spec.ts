import { expect, test, type Page, type Route } from '@playwright/test';
import { resolve } from 'node:path';
import { automationSchema, connectionsSchema, settingsSchema, storeCatalogSchema, storeStatusSchema, type ConfiguredWorkspace } from '../packages/api/src/index';
import { mockBridge } from './bridge-fixture';

const automationBase = {
  configured: true as const,
  revision: 'automation-initial',
  rules: [],
  appliedRules: [],
  profiles: [{ id: 1, name: 'Studio' }, { id: 2, name: 'Workshop' }],
  actionCatalog: { capabilities: [], hostActions: [], sounds: [], apps: [], appsLoaded: false },
  triggerCatalog: { modules: [], properties: [], apps: [], devices: [], types: [{ type: 'PROFILE', label: 'Profile changes' }], appsLoaded: false, devicesLoaded: false },
  creationSupported: true,
  deploymentAvailable: true,
  dirty: false,
  phase: 'ready',
  authorityConfirmed: true,
  lastResult: null,
  recoveryAvailable: true,
  profilesDirty: false,
  sourceChanged: false,
};

const providerBase = {
  truenas: { url: '', name: 'TrueNAS', sensor: '', hasCredential: false },
};

const packageEntry = {
  kind: 'app' as const,
  id: 'example.fixture',
  name: 'Fixture app',
  versionCode: 1,
  versionName: '1.0',
  sha256: '0'.repeat(64),
  description: 'Test package',
  author: 'Fixture author',
  official: false,
  changeLog: '',
};

const storeBase = {
  job: null,
  active: false,
  runtime: { enabled: false, working: false, textEntryEnabled: false, localFilesEnabled: false, commandsEnabled: false, volumeEnabled: false, lastResult: null },
  metrics: { enabled: false, working: false },
  macVolumeAvailable: false,
  hostActions: [],
  downloads: [],
  plugins: [],
};

async function intercept(page: Page, pattern: RegExp, handler: (route: Route, path: string, method: string) => Promise<void>) {
  await page.route(pattern, (route) => {
    const request = route.request();
    return handler(route, new URL(request.url()).pathname, request.method());
  });
}

test('applies the device-wide rule draft with pending profile edits', async ({ page }) => {
  const base = await mockBridge(page);
  const writes: { path: string; body: unknown }[] = [];
  let state = automationSchema.parse(automationBase);

  await intercept(page, /\/api\/automation(?:\/[^?]+)?(?:\?.*)?$/, async (route, path, method) => {
    if (method === 'GET' && path === '/api/automation') return route.fulfill({ json: state });
    const body = route.request().postDataJSON();
    writes.push({ path, body });
    if (method === 'POST' && path === '/api/automation/add') {
      state = automationSchema.parse({
        ...automationBase,
        revision: 'automation-draft',
        dirty: true,
        profilesDirty: true,
        rules: [{
          id: 3,
          name: 'Office brightness',
          enabled: false,
          order: 0,
          editable: true,
          configurable: true,
          issue: null,
          triggerTypes: ['PROFILE'],
          actionTypes: ['BRIGHT'],
          triggers: [{ type: 'PROFILE', supported: true, from: 'profile_1', to: 'profile_2' }],
          actions: [{ type: 'BRIGHT', supported: true, percent: 75 }],
        }],
      });
      return route.fulfill({ json: state });
    }
    if (method === 'POST' && path === '/api/automation/deploy') {
      state = automationSchema.parse({ ...state, revision: 'automation-sent', phase: 'awaiting-verification', lastResult: 'Acknowledged by fixture CoreBAR.' });
      return route.fulfill({ json: state });
    }
    return route.fulfill({ status: 500, json: { error: 'Unexpected automation operation in fixture.' } });
  });

  await page.goto('/automations');
  await page.getByRole('button', { name: 'New automation', exact: true }).click();
  await page.getByLabel('Rule name').fill('Office brightness');
  await page.getByLabel('Action type').selectOption('BRIGHT');
  await page.getByLabel('Percent').fill('75');
  await page.getByRole('button', { name: 'Create rule', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Office brightness' })).toBeVisible();
  expect(writes).toEqual([{
    path: '/api/automation/add',
    body: {
      revision: 'automation-initial', name: 'Office brightness',
      triggers: [{ type: 'PROFILE', fromProfileId: 1, toProfileId: 2, sourceIndex: null }],
      actions: [{ type: 'BRIGHT', percent: 75, sourceIndex: null }],
    },
  }]);
  const confirmLabel = 'Apply automation rules';
  await page.getByRole('button', { name: confirmLabel, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: confirmLabel });
  await expect(dialog).toBeVisible();
  expect(writes).toHaveLength(1);
  await dialog.getByRole('button', { name: confirmLabel, exact: true }).click();
  await expect(page.getByText('CoreBAR acknowledged the list.', { exact: false })).toBeVisible();
  expect(writes[1]).toEqual({ path: '/api/automation/deploy', body: { revision: 'automation-draft', confirm: true, authorityConfirmed: true, confirmEmpty: false } });
  expect(base.writes).toEqual([]);
});

test('takes the reviewed download through confirmation and blocks an uncertain retry', async ({ page }) => {
  const base = await mockBridge(page);
  const writes: { path: string; body: unknown }[] = [];
  let state = storeStatusSchema.parse(storeBase);
  const download = { ...packageEntry, bytes: 4096 };
  let checks = 0;

  await intercept(page, /\/api\/workspace\/(?:apps|open-app)$/, async (route, path, method) => {
    if (method === 'GET' && path === '/api/workspace/apps') {
      return route.fulfill({ json: { apps: [{
        application: packageEntry.id, appName: packageEntry.name, allowProfile: true, supported: true,
        systemApp: false, isScreensaver: false, configurable: true, configLabel: 'Open configuration',
        versionCode: packageEntry.versionCode, versionName: packageEntry.versionName,
      }] } });
    }
    expect(route.request().postDataJSON()).toEqual({ application: packageEntry.id });
    return route.fulfill({ json: { url: 'https://fixture.example/app?sessionToken=fixture' } });
  });

  await intercept(page, /\/api\/store\/.+$/, async (route, path, method) => {
    if (method === 'GET' && path === '/api/store/status') return route.fulfill({ json: state });
    if (method === 'GET' && path === '/api/store/catalog') {
      return route.fulfill({ json: storeCatalogSchema.parse({ items: [{ ...packageEntry, icon: null, previews: [] }], page: 1, total: 1 }) });
    }
    writes.push({ path, body: route.request().postDataJSON() });
    if (method === 'POST' && path === '/api/store/download') {
      state = { ...state, downloads: [download] };
      return route.fulfill({ json: download });
    }
    if (method === 'POST' && path === '/api/store/install') {
      state = { ...state, job: { operation: 'install', state: 'uncertain', packageName: packageEntry.id, message: 'Installation could not be verified.' } };
      return route.fulfill({ json: { job: state.job, active: false } });
    }
    if (method === 'POST' && path === '/api/store/inspect' && state.job) {
      checks += 1;
      state = { ...state, job: { ...state.job, observed: { status: checks === 1 ? 'UNKNOWN' : 'INSTALLED' } } };
      return route.fulfill({ json: { job: state.job } });
    }
    return route.fulfill({ status: 500, json: { error: 'Unexpected marketplace operation in fixture.' } });
  });

  await page.goto('/marketplace');
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  await expect(page.getByText('Fixture app downloaded and verified.')).toBeVisible();
  await page.getByRole('tab', { name: 'Installed and downloaded' }).click();
  const install = page.getByRole('button', { name: 'Install on CoreBAR', exact: true });
  await install.click();
  expect(writes).toHaveLength(1);
  await page.getByRole('dialog', { name: 'Install on CoreBAR' }).getByRole('button', { name: 'Install on CoreBAR' }).click();
  await expect(page.getByText('Installation could not be verified.')).toBeVisible();
  await expect(install).toBeDisabled();
  await page.getByRole('button', { name: 'Check device status' }).click();
  await expect(page.getByText('UNKNOWN', { exact: true })).toBeVisible();
  await expect(install).toBeDisabled();
  await page.getByRole('button', { name: 'Check device status' }).click();
  await expect(install).toBeEnabled();
  expect(writes.slice(0, 2)).toEqual([
    { path: '/api/store/download', body: { kind: 'app', id: packageEntry.id, sha256: packageEntry.sha256 } },
    { path: '/api/store/install', body: { id: packageEntry.id, sha256: packageEntry.sha256, confirm: true } },
  ]);
  await page.getByRole('button', { name: 'Read installed apps' }).click();
  await page.getByRole('button', { name: 'Open configuration' }).click();
  const handoff = page.getByRole('link', { name: 'Open in browser' });
  await expect(handoff).toHaveAttribute('href', 'https://fixture.example/app?sessionToken=fixture');
  await expect(handoff).toHaveAttribute('target', '_blank');
  await expect(handoff).toHaveAttribute('rel', 'noreferrer noopener');
  expect(base.writes).toEqual([]);
});

test('persists appearance and disables unavailable Mac runtimes', async ({ page }) => {
  const base = await mockBridge(page);
  let theme = 'dark';
  const preferenceWrites: unknown[] = [];
  const metricWrites: unknown[] = [];
  const status = storeStatusSchema.parse(storeBase);
  await intercept(page, /\/api\/(?:preferences|runtime|connections|store\/(?:status|enable-metrics))$/, async (route, path, method) => {
    if (path === '/api/runtime') return route.fulfill({ json: { mode: 'docker', authRequired: false, capabilities: { macHostActions: false } } });
    if (path === '/api/connections') return route.fulfill({ json: providerBase });
    if (path === '/api/store/status') return route.fulfill({ json: status });
    if (path === '/api/store/enable-metrics' && method === 'POST') {
      metricWrites.push(route.request().postDataJSON());
      return route.fulfill({ json: status.metrics });
    }
    if (path === '/api/preferences' && method === 'POST') {
      const input = route.request().postDataJSON() as { theme: string };
      preferenceWrites.push(input);
      theme = input.theme;
    }
    return route.fulfill({ json: { theme } });
  });

  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'Enable Mac actions' })).toBeDisabled();
  await expect(page.getByRole('heading', { name: 'Metrics Source', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start sharing metrics' })).toBeDisabled();
  await expect(page.getByLabel('Editing profile')).toHaveCount(0);
  expect(metricWrites).toEqual([]);
  await page.getByRole('button', { name: 'Light', exact: true }).click();
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Light', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(preferenceWrites).toEqual([{ theme: 'light' }]);
  expect(base.writes).toEqual([]);
});

test('populated secondary screens fit a 375px viewport', async ({ page }) => {
  const base = await mockBridge(page);
  await page.setViewportSize({ width: 375, height: 820 });
  const automation = automationSchema.parse({
    ...automationBase,
    rules: [{ id: 3, name: 'Evening workspace', enabled: true, order: 0, editable: true, configurable: true, issue: null,
      triggerTypes: ['PROFILE'], actionTypes: ['DELAY'],
      triggers: [{ type: 'PROFILE', supported: true, from: 'profile_1', to: 'profile_2' }],
      actions: [{ type: 'DELAY', supported: true, seconds: 30 }],
    }],
  });
  await intercept(page, /\/api\/(?:automation|store\/(?:catalog|status)|connections)(?:\?.*)?$/, async (route, path) => {
    if (path === '/api/automation') return route.fulfill({ json: automation });
    if (path === '/api/connections') return route.fulfill({ json: { truenas: { ...providerBase.truenas, hasCredential: true } } });
    if (path === '/api/store/status') return route.fulfill({ json: storeStatusSchema.parse(storeBase) });
    if (path === '/api/store/catalog') return route.fulfill({ json: storeCatalogSchema.parse({ page: 1, total: 1, items: [{
      ...packageEntry, name: 'Fixture desktop integration', description: 'A compatible integration app with a configuration page and a launcher placement.', icon: null, previews: [],
    }] }) });
    return route.fallback();
  });
  await intercept(page, /\/api\/runtime$/, (route) => route.fulfill({ json: { mode: 'local', authRequired: false, capabilities: { macHostActions: true } } }));

  async function capture(screen: string, destination: string, cardTitle: string) {
    const documentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(documentWidth).toBeLessThanOrEqual(375);
    const header = page.getByRole('heading', { name: cardTitle, exact: true }).locator('xpath=ancestor::header[1]');
    await expect(header).toHaveCSS('border-top-width', '0px');
    await expect(header).toHaveCSS('border-bottom-width', '1px');
    await expect(header).toHaveCSS('padding-inline-start', '16px');
    const current = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: destination, exact: true });
    await expect(current).toHaveAttribute('aria-current', 'page');
    await expect.poll(() => current.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      const navigation = element.closest('nav')?.getBoundingClientRect();
      return Boolean(navigation && bounds.left >= Math.max(navigation.left, 0) - 1 && bounds.right <= Math.min(navigation.right, window.innerWidth) + 1);
    })).toBe(true);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.addStyleTag({ content: 'nextjs-portal { visibility: hidden; }' });
    await page.screenshot({ path: resolve('artifacts', 'redesign-qa', `${screen}-mobile.png`), fullPage: true, animations: 'disabled' });
  }

  await page.goto('/automations');
  await page.getByRole('button', { name: 'New automation', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Evening workspace' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'When', exact: true })).toBeVisible();
  await capture('automations', 'Automations', 'Evening workspace');

  await page.goto('/marketplace');
  await expect(page.getByRole('heading', { name: 'Fixture desktop integration' })).toBeVisible();
  await capture('marketplace', 'Marketplace', 'Fixture desktop integration');

  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Mac actions' })).toBeVisible();
  await expect(page.getByText('Credential saved', { exact: true })).toBeVisible();
  await capture('settings', 'Settings', 'Mac actions');

  await page.goto('/devices');
  await expect(page.getByRole('heading', { name: 'Devices', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'CoreBAR connection', exact: true })).toBeVisible();
  await capture('devices', 'Devices', 'CoreBAR connection');
  expect(base.writes).toEqual([]);
});

test('scopes hardware settings to the selected device and keeps navigation read-only', async ({ page }) => {
  const inventory: ConfiguredWorkspace['modules'] = {
    profiles: [{ id: 1, name: 'Studio' }, { id: 2, name: 'Workshop' }],
    modules: [
      { id: 6, name: 'Desk Sense', kind: 'sense-cube', profiles: [], online: true },
      { id: 7, name: 'Shelf Sense', kind: 'sense-cube', profiles: [], online: true },
      { id: 8, name: 'Desk Vivo', kind: 'vivo-cube', profiles: [] },
    ],
  };
  const base = await mockBridge(page, { workspace: {
    modules: inventory,
    appliedModules: inventory,
    weather: { available: true, configured: true, localOnly: true, deviceStatus: 'not-verified', applyAvailable: false, reason: '' },
  } });
  const settings = settingsSchema.parse({
    project: base.workspace,
    inventory,
    screensaver: { available: true, phase: 'ready', revision: 'fixture-screensaver', mediaConfigured: true,
      settings: { featureEnabled: true, lockTime: 'TIME_1MIN' }, delayOptions: [{ value: 'TIME_1MIN', label: '1 minute' }] },
    sensitivities: [
      { moduleId: 6, available: true, value: 68, revision: 'desk-sensitivity' },
      { moduleId: 7, available: true, value: 40, revision: 'shelf-sensitivity' },
    ],
    backups: [
      { backupId: 'desk-backup', moduleId: 6, before: 60, value: 68, state: 'verified' },
      { backupId: 'shelf-backup', moduleId: 7, before: 35, value: 40, state: 'verified' },
    ],
    maintenance: { state: 'ready', requestedAt: null, canRestart: true, lastResult: null },
  });
  let reads = 0;
  await intercept(page, /\/api\/settings(?:\?.*)?$/, (route, _path, method) => {
    if (method !== 'GET') return route.fallback();
    reads += 1;
    return route.fulfill({ json: settings });
  });
  await page.route('**/api/workspace/module-preparation', (route) => route.fulfill({ json: { modules: [] } }));
  await page.route('**/api/connections', (route) => route.fulfill({ json: providerBase }));
  await page.route('**/api/store/status', (route) => route.fulfill({ json: storeBase }));
  await page.setViewportSize({ width: 375, height: 820 });

  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  const readSettings = page.getByRole('button', { name: 'Read current settings', exact: true });
  await page.goto('/devices');
  await expect(nav.getByRole('link')).toHaveText(['Devices', 'Profiles', 'Automations', 'Marketplace', 'Settings']);
  await expect(page.getByRole('button', { name: 'Check connection' })).toBeEnabled();
  await expect(page.getByText('Find and pair your CoreBAR, and manage hardware settings.', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Choose a profile', exact: true })).toHaveCount(0);
  await expect(readSettings).toBeVisible();
  await expect(page.getByText('Module inventory', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Editing profile')).toHaveCount(0);

  await nav.getByRole('link', { name: 'Profiles', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Customize' })).toBeVisible();
  await expect(readSettings).toHaveCount(0);
  const rail = page.getByRole('navigation', { name: 'Module selection' });
  await rail.getByRole('button', { name: /Desk Sense/ }).click();
  await expect(rail.getByRole('button', { name: /Desk Sense/ })).toHaveAttribute('aria-current', 'true');
  const module = page.getByRole('region', { name: 'Desk Sense', exact: true });
  await expect(module).toBeVisible();
  const options = page.getByRole('complementary', { name: 'Desk Sense' });
  await expect(options.getByRole('textbox', { name: 'Module name' })).toHaveValue('Desk Sense');
  await expect(readSettings).toHaveCount(0);
  expect(reads).toBe(0);

  await nav.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByLabel('Editing profile')).toHaveCount(0);
  await expect(readSettings).toHaveCount(0);
  await expect(page.getByText('Module inventory', { exact: true })).toHaveCount(0);
  expect(reads).toBe(0);
  await nav.getByRole('link', { name: 'Devices', exact: true }).click();
  await readSettings.click();
  await expect(page.getByRole('heading', { name: 'CoreBAR maintenance' })).toBeVisible();
  await expect(page.getByText('Weather settings for export', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Screensaver', exact: true })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Tap sensitivity' })).toHaveCount(2);
  await expect(page.getByRole('heading', { name: 'Sensitivity recovery' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  expect(reads).toBe(1);
  expect(base.writes).toEqual([]);
  expect(base.unexpected).toEqual([]);
});

test('stores the TrueNAS credential through POST and clears the API key input', async ({ page }) => {
  await mockBridge(page);
  const writes: unknown[] = [];
  let state = connectionsSchema.parse(providerBase);
  await intercept(page, /\/api\/connections(?:\/truenas)?$/, (route, path, method) => {
    if (method === 'POST' && path === '/api/connections/truenas') {
      writes.push(route.request().postDataJSON());
      state = { truenas: { url: 'https://fixture.example', name: 'TrueNAS', sensor: '', hasCredential: true } };
    }
    return route.fulfill({ json: state });
  });
  await page.goto('/providers/truenas');
  await page.getByLabel('Server URL').fill('https://fixture.example');
  const key = page.getByLabel('TrueNAS API key');
  await key.fill('fixture-api-key');
  await page.getByRole('button', { name: 'Save connection', exact: true }).click();
  await expect(page.getByText('Connection settings saved.', { exact: true })).toBeVisible();
  await expect(key).toHaveValue('');
  expect(writes).toEqual([{ url: 'https://fixture.example', name: 'TrueNAS', sensor: '', key: 'fixture-api-key' }]);
});
