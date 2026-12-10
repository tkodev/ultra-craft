import { expect, test, type Page } from '@playwright/test';
import { initialRevision, mockBridge } from './bridge-fixture';

const profiles = [{ id: 1, name: 'Studio' }, { id: 2, name: 'Workshop' }];

async function workspaceResponse(page: Page) {
  return page.evaluate(async () => {
    const response = await fetch('/api/workspace');
    return await response.json();
  });
}

test('creates a native widget with its catalog name by omitting an empty name', async ({ page }) => {
  const base = await mockBridge(page);
  const payloads: unknown[] = [];
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Profiles', exact: true, level: 1 })).toBeVisible();
  const workspace = await workspaceResponse(page);
  await page.route('**/api/workspace/add-native', async (route) => {
    payloads.push(route.request().postDataJSON());
    return route.fulfill({ json: workspace });
  });

  await page.getByRole('button', { name: 'Add widget', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('combobox', { name: 'Widget settings' }).selectOption('TIMER');
  await editor.getByRole('button', { name: 'Add to profile', exact: true }).click();
  await expect(editor).toBeHidden();
  expect(payloads).toEqual([{ revision: initialRevision, profileId: 1, type: 'TIMER', params: {} }]);
  expect(base.writes).toEqual([]);
});

test('sends the native brightness target for a Knob binding', async ({ page }) => {
  const modules = { profiles, modules: [{ id: 9, name: 'Desk Knob', kind: 'knob-key', profiles: [{
    profileId: 1, targetProfile: null, bindings: [{ control: 'rotation', event: 'turnLeft', state: 'unconfigured', canCreate: true }],
  }] }] };
  const base = await mockBridge(page, { workspace: { modules } });
  const payloads: unknown[] = [];
  await page.goto('/?module=9');
  await expect(page.getByRole('combobox', { name: 'Target' })).toBeVisible();
  const workspace = await workspaceResponse(page);
  await page.route('**/api/workspace/knob-binding', async (route) => {
    payloads.push(route.request().postDataJSON());
    return route.fulfill({ json: workspace });
  });
  await page.getByRole('combobox', { name: 'Target' }).selectOption({ label: 'CoreBAR brightness' });
  await page.getByRole('button', { name: 'Save binding' }).click();
  await expect.poll(() => payloads.length).toBe(1);
  expect(payloads).toEqual([{
    revision: initialRevision, moduleId: 9, profileId: 1, event: 'turnLeft', control: 'rotation', operation: 'create', target: 'local:bright',
  }]);
  expect(base.writes).toEqual([]);
});

test('retains a prepared Vivo candidate after a separate read and saves with confirmation', async ({ page }) => {
  const modules = { profiles, modules: [{ id: 10, name: 'Desk Vivo', kind: 'vivo-cube', profiles: [] }] };
  const base = await mockBridge(page, { workspace: { modules } });
  const payloads: Record<string, unknown>[] = [];
  const layers = [{ id: 1, name: 'Default layer', default: true, widgets: [] }];
  const addition = { operation: 'add', name: 'Reading layer' };
  await page.route(/\/api\/workspace\/module-preparation(?:\?.*)?$/,  (route) => route.fulfill({
    json: { modules: [{ id: 10, name: 'Desk Vivo', kind: 'vivo-cube', canPrepareVivo: true, vivo: { supported: true, layers } }] },
  }));
  await page.route('**/api/workspace/prepare-module', async (route) => {
    const input = route.request().postDataJSON() as Record<string, unknown>;
    payloads.push(input);
    if (input.operation === 'status-vivo') {
      return route.fulfill({ json: { operation: 'status-vivo', status: 'device-status', available: true, complete: true, fields: { firmwareName: { available: true, value: 'Fixture Vivo firmware' } } } });
    }
    return route.fulfill({ json: { operation: 'vivo', status: input.saveLocal ? 'local-saved' : 'unapplied', archiveBase64: 'Zml4dHVyZQ==', layers: [...layers, { id: 2, name: 'Reading layer', default: false, widgets: [] }] } });
  });

  await page.goto('/?module=10');
  await page.getByLabel('New layer name').fill('Reading layer');
  await page.getByRole('button', { name: 'Add layer', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Reading layer' })).toBeVisible();
  await page.getByRole('button', { name: 'Read device status' }).click();
  await expect(page.getByText('Fixture Vivo firmware')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Reading layer' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Download prepared configuration archive' })).toBeVisible();
  await page.getByRole('button', { name: 'Save prepared changes' }).click();
  const confirm = page.getByRole('dialog', { name: 'Save prepared changes' });
  await expect(confirm).toBeVisible();
  expect(payloads).toHaveLength(2);
  await confirm.getByRole('button', { name: 'Save prepared changes' }).click();
  await expect(confirm).toBeHidden();
  expect(payloads).toEqual([
    { operation: 'vivo', revision: initialRevision, moduleId: 10, profileId: 1, layerChanges: [addition] },
    { operation: 'status-vivo', revision: initialRevision, moduleId: 10, profileId: 1 },
    { operation: 'vivo', revision: initialRevision, moduleId: 10, profileId: 1, layerChanges: [addition], saveLocal: true, confirmLocal: true },
  ]);
  expect(base.writes).toEqual([]);
});

test('only offers supported wired additions and requires local confirmation', async ({ page }) => {
  const base = await mockBridge(page);
  const payloads: Record<string, unknown>[] = [];
  await page.route('**/api/workspace/prepare-module', async (route) => {
    const input = route.request().postDataJSON() as Record<string, unknown>;
    payloads.push(input);
    if (input.operation === 'discover-wired') {
      return route.fulfill({ json: { status: 'module-discovery', complete: true, modules: [
        { identity: 'one', kind: 'knob-key', configured: false, identityMatches: true },
        { identity: 'two', kind: 'unknown', configured: false, identityMatches: true },
      ] } });
    }
    return route.fulfill({ json: { status: 'local-saved', gatewayLocal: { pending: true, reason: 'Fixture gateway changes saved locally.' } } });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Connect module', exact: true }).click();
  await page.getByRole('button', { name: 'Scan connected modules', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: /unknown/ })).toBeDisabled();
  await page.getByRole('checkbox', { name: /knob-key/ }).check();
  await page.getByRole('button', { name: 'Add selected modules locally' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add selected modules locally' });
  await expect(dialog).toBeVisible();
  expect(payloads).toHaveLength(1);
  await dialog.getByRole('button', { name: 'Add selected modules locally' }).click();
  await expect(page.getByText('Modules added to the draft.')).toBeVisible();
  expect(payloads[1]).toEqual({ operation: 'add-discovered-wired', revision: initialRevision, profileId: 1, identities: ['one'], confirmLocal: true });
  expect(base.writes).toEqual([]);
});
