import { expect, test, type Page } from '@playwright/test';
import { type ConfiguredWorkspace } from '../../packages/api/src/index';
import { initialRevision, mockBridge } from './bridge-fixture';

async function readWorkspace(page: Page) {
  return page.evaluate(async () => (await fetch('/api/workspace')).json() as Promise<ConfiguredWorkspace>);
}

function projectWithWidget(widget: ConfiguredWorkspace['project']['profiles'][number]['widgets'][number]): ConfiguredWorkspace['project'] {
  return {
    format: 'umpf-sqlite',
    moduleCount: 0,
    profiles: [{ id: 1, name: 'Studio', preferred: true, showName: false, hasIcon: false, widgets: [widget] }],
  };
}

const runtime = {
  enabled: false, working: false, textEntryEnabled: false, localFilesEnabled: false,
  commandsEnabled: false, volumeEnabled: false, lastResult: null,
};

const library = {
  job: null, active: false, runtime,
  metrics: { enabled: false, working: false, source: null, systemId: null, temperatureAvailable: false },
  macVolumeAvailable: false, hostActions: [], downloads: [], plugins: [],
};

test('keeps custom World Clock values editable and applies presets only to the local draft', async ({ page }) => {
  const project = projectWithWidget({
    id: 11, name: 'Imported clock', kind: 'worldClock', nativeType: 'WORLD_TIME',
    order: 0, removable: true, editableName: true, params: { offset: 'GMT+12:45', timeZone: 'Custom island' },
  });
  const base = await mockBridge(page, { workspace: {
    project, appliedProject: project,
    widgetCatalog: [{
      type: 'WORLD_TIME', name: 'World Clock', slots: 1,
      fields: [
        { key: 'offset', label: 'UTC offset', type: 'text', required: true },
        { key: 'timeZone', label: 'City label', type: 'text', required: true },
      ],
      presets: [{ offset: 'GMT+5:45', timeZone: 'Kathmandu - Nepal' }],
    }],
  } });
  await page.goto('/');
  const workspace = await readWorkspace(page);
  const edits: unknown[] = [];
  await page.route('**/api/workspace/configure-native', (route) => {
    edits.push(route.request().postDataJSON());
    return route.fulfill({ json: workspace });
  });

  await page.getByRole('button', { name: 'Imported clock', exact: true }).click();
  const preset = page.getByLabel('World clock preset');
  const offset = page.getByLabel('UTC offset');
  const city = page.getByLabel('City label');
  await expect(preset).toHaveValue('-1');
  await expect(offset).toHaveValue('GMT+12:45');
  await expect(city).toHaveValue('Custom island');
  await preset.selectOption('0');
  await expect(offset).toHaveValue('GMT+5:45');
  await expect(city).toHaveValue('Kathmandu - Nepal');
  await offset.fill('GMT+6:00');
  await expect(preset).toHaveValue('-1');
  expect(edits).toEqual([]);
  await page.locator('form').filter({ has: preset }).getByRole('button', { name: 'Update draft', exact: true }).click();
  await expect(page.getByText('Draft updated. Review to save or apply.')).toBeVisible();
  expect(edits).toEqual([{ revision: initialRevision, id: 11, params: { offset: 'GMT+6:00', timeZone: 'Kathmandu - Nepal' } }]);
  expect(base.writes).toEqual([]);
});

test('refreshes typed capability choices and preserves action identities when ordering a module sequence', async ({ page }) => {
  const capability = {
    packageName: 'com.example.player', actionId: 'play', appName: 'Fixture Player', name: 'Play',
    parameters: [
      { id: 'room', name: 'Room', type: 'select', provider: 'static', items: [{ value: 'studio', label: 'Studio' }, { value: 'shop', label: 'Workshop' }] },
      { id: 'track', name: 'Track', type: 'select', provider: 'remote', searchable: true, required: true, dependsOn: ['room'],
        optionSets: [{ optionsFor: { room: 'studio' }, searchText: 'First', items: [{ value: 'one', label: 'Track One' }] }] },
      { id: 'resume', name: 'Resume', type: 'boolean' },
      { id: 'volume', name: 'Volume', type: 'number' },
    ],
  };
  const play = { type: 'APP_CAPABILITY', packageName: capability.packageName, actionId: capability.actionId, params: { room: 'studio', track: 'one' }, sourceIndex: 5 };
  const delay = { type: 'DELAY', seconds: 1, sourceIndex: 3 };
  const catalog = [
    { type: 'DELAY', label: 'Delay', fields: [{ key: 'seconds', label: 'Seconds', type: 'number', default: 1 }] },
    { type: 'APP_CAPABILITY', label: 'App capability', capabilities: [capability], fields: [] },
  ];
  const profiles = [{ id: 1, name: 'Studio' }, { id: 2, name: 'Workshop' }];
  const modules = { profiles, modules: [{
    id: 9, name: 'Desk Dot Key', kind: 'dot-key', online: false,
    profiles: [{ profileId: 1, targetProfile: null, bindings: [{ button: 'button1', event: 'click', state: 'enabled' }] }],
  }] };
  const scenario = {
    modules,
    moduleActions: [{
      moduleId: 9, profileId: 1, button: 'button1', event: 'click', supported: true,
      empty: false, enabled: true, eligible: true, actions: [delay, play],
    }],
    sceneCards: { actions: catalog, widgets: [], appsLoaded: true },
  };
  const base = await mockBridge(page, { workspace: scenario });
  await page.route('**/api/workspace/module-preparation', (route) => route.fulfill({ json: { modules: [] } }));

  let workspace: ConfiguredWorkspace;
  const refreshes: unknown[] = [];
  const writes: unknown[] = [];
  await page.route('**/api/workspace/refresh-scene-actions', (route) => {
    refreshes.push(route.request().postDataJSON());
    if (refreshes.length === 2) {
      capability.parameters[1].optionSets!.push({
        optionsFor: { room: 'shop' }, searchText: 'Second', items: [{ value: 'two', label: 'Track Two' }],
      });
    }
    return route.fulfill({ json: workspace });
  });
  await page.route('**/api/workspace/module-actions', (route) => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: workspace });
  });
  await page.goto('/?module=9');
  workspace = { ...await readWorkspace(page), ...scenario };
  await page.route('**/api/workspace', (route) => route.fulfill({ json: workspace }));

  const action = page.getByRole('group', { name: 'Action 2', exact: true });
  await expect(action.getByLabel('Track', { exact: true })).toHaveValue('one');
  await action.getByLabel('Search Track').fill('More');
  await action.getByRole('button', { name: 'Search choices' }).click();
  await expect.poll(() => refreshes.length).toBe(1);
  expect(refreshes[0]).toEqual({ revision: initialRevision, capabilities: [{
    packageName: play.packageName, actionId: play.actionId, params: play.params, searches: { track: ['First', 'More'] },
  }] });

  await action.getByLabel('Room').selectOption('shop');
  await expect(action.getByLabel('Track', { exact: true })).toHaveValue('');
  await expect(action.getByLabel('Track', { exact: true })).toBeDisabled();
  await action.getByLabel('Resume').selectOption('false');
  await action.getByLabel('Volume').fill('2.5');
  await action.getByRole('button', { name: 'Refresh parameter choices' }).click();
  await expect.poll(() => refreshes.length).toBe(2);
  expect(refreshes[1]).toEqual({ revision: initialRevision, capabilities: [{
    packageName: play.packageName, actionId: play.actionId, params: { room: 'shop', resume: false, volume: 2.5 }, searches: {},
  }] });
  await action.getByLabel('Track', { exact: true }).selectOption('two');
  await action.getByRole('button', { name: 'Move earlier' }).click();
  await page.getByLabel('On-device prompt').fill('Play in workshop');
  await page.getByLabel('Show prompt').check();
  expect(writes).toEqual([]);
  await page.getByRole('button', { name: 'Update draft', exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toEqual({
    revision: initialRevision, moduleId: 9, profileId: 1, event: 'click', button: 'button1',
    operation: 'save', promptText: 'Play in workshop', promptEnabled: true,
    actions: [{ ...play, params: { room: 'shop', track: 'two', resume: false, volume: 2.5 } }, delay],
  });
  expect(base.writes).toEqual([]);
});

test('browses marketplace pages without writes and loads previews only from opened details', async ({ page }) => {
  const base = await mockBridge(page);
  const description = '<strong>Vendor description</strong>';
  const changeLog = '<em>Vendor change log</em>';
  const media = '/api/marketplace/media?kind=app&id=example.fixture&index=0';
  const reads: { kind: string | null; page: number; keyword: string | null }[] = [];
  let images = 0;
  await page.route('**/api/store/status', (route) => route.fulfill({ json: library }));
  await page.route('**/api/store/catalog?**', (route) => {
    const query = new URL(route.request().url()).searchParams;
    const kind = query.get('kind');
    const pageNumber = Number(query.get('page'));
    const keyword = query.get('keyword') || '';
    reads.push({ kind, page: pageNumber, keyword });
    return route.fulfill({ json: { page: pageNumber, total: 41, items: [{
      kind, id: 'example.fixture', name: `${kind} page ${pageNumber}`, versionCode: 1, versionName: '1.0',
      sha256: '0'.repeat(64), description, changeLog, author: 'Fixture vendor', official: false, icon: null, previews: [media],
    }] } });
  });
  await page.route('**/api/marketplace/media?**', (route) => {
    images += 1;
    return route.fulfill({
      contentType: 'image/png',
      body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XW7kAAAAASUVORK5CYII=', 'base64'),
    });
  });

  await page.goto('/marketplace');
  await expect(page.getByText(description, { exact: true })).toBeVisible();
  expect(images).toBe(0);
  await page.getByRole('button', { name: 'app page 1 package details' }).click();
  const details = page.getByRole('dialog', { name: 'app page 1' });
  await expect(details.getByText(changeLog, { exact: true })).toBeVisible();
  await expect.poll(() => images).toBe(1);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'app page 2' })).toBeVisible();
  await page.getByLabel('Search marketplace').fill('desk & clock');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'app page 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'app page 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Plugins', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'plugin page 1' })).toBeVisible();
  expect(reads).toEqual([
    { kind: 'app', page: 1, keyword: '' }, { kind: 'app', page: 2, keyword: '' },
    { kind: 'app', page: 1, keyword: 'desk & clock' }, { kind: 'app', page: 2, keyword: 'desk & clock' },
    { kind: 'plugin', page: 1, keyword: 'desk & clock' },
  ]);
  expect(base.writes).toEqual([]);
});

test('keeps Mac permissions opt-in and sends only choices confirmed for the runtime', async ({ page }) => {
  const base = await mockBridge(page);
  const writes: unknown[] = [];
  const status = { ...library, macVolumeAvailable: true };
  await page.route('**/api/runtime', (route) => route.fulfill({
    json: { mode: 'local', authRequired: false, capabilities: { macHostActions: true } },
  }));
  await page.route('**/api/connections', (route) => route.fulfill({ json: {
    truenas: { url: '', name: 'TrueNAS', sensor: '', hasCredential: false },
    beszel: { url: '', name: 'Beszel', sensor: '', hasCredential: false, systemId: '' },
  } }));
  await page.route('**/api/store/status', (route) => route.fulfill({ json: status }));
  await page.route('**/api/store/enable', (route) => {
    writes.push(route.request().postDataJSON());
    status.runtime = { ...runtime, enabled: true, working: true, localFilesEnabled: true, volumeEnabled: true };
    return route.fulfill({ json: status.runtime });
  });

  await page.goto('/settings');
  await page.getByText('Mac permissions', { exact: true }).click();
  const textEntry = page.getByRole('switch', { name: 'Allow configured text entry' });
  const files = page.getByRole('switch', { name: 'Allow configured files, folders and apps to open' });
  const commands = page.getByRole('switch', { name: 'Allow exact configured shell commands' });
  const volume = page.getByRole('switch', { name: 'Allow Knob bindings to control Mac volume' });
  for (const permission of [textEntry, files, commands, volume]) await expect(permission).toHaveAttribute('aria-checked', 'false');
  await files.click();
  await volume.click();
  const label = 'Enable Mac actions';
  await page.getByRole('button', { name: label, exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: label });
  expect(writes).toEqual([]);
  await confirmation.getByRole('button', { name: label, exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop Mac actions' })).toBeVisible();
  expect(writes).toEqual([{ enabled: true, confirm: true, textEntry: false, localFiles: true, commands: false, volume: true }]);
  expect(base.writes).toEqual([]);
});

test('checks and repairs authentication only after confirming pairing with the saved CoreBAR', async ({ page }) => {
  const base = await mockBridge(page);
  let status = {
    configured: true, host: '192.0.2.8', paired: true, pairing: false, state: 'unchecked',
    checkedAt: null as string | null, version: null,
  };
  const writes: string[] = [];
  await page.route('**/api/device/status', (route) => route.fulfill({ json: status }));
  await page.route('**/api/device/check', (route) => {
    writes.push('check');
    status = { ...status, state: 'authentication-failed', checkedAt: '2026-01-01T00:00:00.000Z' };
    return route.fulfill({ json: status });
  });
  await page.route('**/api/device/pair', (route) => {
    writes.push('pair');
    status = { ...status, state: 'authenticated' };
    return route.fulfill({ json: status });
  });

  await page.goto('/devices');
  const devices = page.getByRole('region', { name: 'Devices' });
  await devices.getByRole('button', { name: 'Check connection' }).click();
  await expect(devices.getByText('Authentication failed', { exact: true })).toBeVisible();
  await devices.getByRole('button', { name: 'Pair again' }).click();
  const confirmation = page.getByRole('dialog', { name: 'Confirm CoreBAR pairing' });
  await expect(confirmation.getByText('192.0.2.8')).toBeVisible();
  expect(writes).toEqual(['check']);
  await confirmation.getByRole('button', { name: 'Start pairing' }).click();
  await expect(devices.getByText('CoreBAR verified', { exact: true })).toBeVisible();
  await expect(confirmation).toBeHidden();
  expect(writes).toEqual(['check', 'pair']);
  expect(base.writes).toEqual([]);
});

test('keeps the Weather key private and retains it when saving only temperature units', async ({ page }) => {
  const base = await mockBridge(page, { workspace: { weather: {
    available: true, configured: true, isUnitFahrenheit: false, localOnly: true, deviceStatus: 'not-verified',
    applyAvailable: false, reason: '',
  } } });
  const workspace = base.workspace;
  let saved = workspace;
  const writes: unknown[] = [];
  await page.route('**/api/settings', (route) => route.fulfill({ json: {
    project: saved, inventory: workspace.modules, screensaver: { available: false, phase: 'ready' },
    sensitivities: [], backups: [],
    maintenance: { state: 'ready', requestedAt: null, canRestart: true, lastResult: null },
  } }));
  await page.route('**/api/workspace/configure-weather', (route) => {
    writes.push(route.request().postDataJSON());
    saved = { ...workspace, revision: 'weather-saved', weather: { ...workspace.weather, isUnitFahrenheit: true } };
    return route.fulfill({ json: saved });
  });

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Read current settings' }).click();
  await page.getByText('Weather settings for export', { exact: true }).click();
  await expect(page.getByLabel('AccuWeather API key')).toHaveValue('');
  const unit = page.getByLabel('Temperature unit');
  await expect(unit).toHaveValue('false');
  await unit.selectOption('true');
  const label = 'Save Weather settings locally';
  await page.getByRole('button', { name: label, exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: label });
  expect(writes).toEqual([]);
  await confirmation.getByRole('button', { name: label, exact: true }).click();
  await expect(page.getByText('Weather settings saved in the exportable project.')).toBeVisible();
  await expect(unit).toHaveValue('true');
  expect(writes).toEqual([{ revision: initialRevision, isUnitFahrenheit: true, confirmLocal: true }]);
  expect(base.writes).toEqual([]);
});
