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

  await page.getByRole('button', { name: 'Add widget · Empty slot 3', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('combobox', { name: 'Widget settings' }).selectOption('TIMER');
  await editor.getByRole('button', { name: 'Add to profile', exact: true }).click();
  await expect(editor).toBeHidden();
  expect(payloads).toEqual([{ revision: initialRevision, profileId: 1, type: 'TIMER', params: {} }]);
  expect(base.writes).toEqual([]);
});

test('sends the native brightness target for a Knob binding', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const modules = { profiles, modules: [{ id: 9, name: 'Desk Knob', kind: 'knob-key', profiles: [{
    profileId: 1, targetProfile: null, bindings: [{ control: 'rotation', event: 'turnLeft', state: 'unconfigured', canCreate: true }],
  }] }] };
  const base = await mockBridge(page, { workspace: { modules } });
  const payloads: unknown[] = [];
  await page.goto('/?module=9');
  const target = page.getByRole('combobox', { name: 'Target' });
  await expect(target).toBeVisible();
  const bindingOptions = page.getByRole('complementary').filter({ has: target });
  await expect(bindingOptions.locator('header')).toHaveCSS('border-bottom-width', '1px');
  const [actions, bindingCard] = await Promise.all([
    page.getByRole('region', { name: 'Actions', exact: true }).boundingBox(),
    bindingOptions.boundingBox(),
  ]);
  expect(bindingCard!.height).toBeCloseTo(actions!.height);
  const options = page.getByRole('complementary', { name: 'Desk Knob' });
  await expect(options.getByRole('textbox', { name: 'Module name' })).toHaveValue('Desk Knob');
  await expect(options.getByText('Review a wired replacement', { exact: true })).toHaveCount(0);
  const workspace = await workspaceResponse(page);
  await page.route('**/api/workspace/knob-binding', async (route) => {
    payloads.push(route.request().postDataJSON());
    return route.fulfill({ json: workspace });
  });
  await target.selectOption({ label: 'CoreBAR brightness' });
  await page.getByRole('button', { name: 'Save binding' }).click();
  await expect.poll(() => payloads.length).toBe(1);
  expect(payloads).toEqual([{
    revision: initialRevision, moduleId: 9, profileId: 1, event: 'turnLeft', control: 'rotation', operation: 'create', target: 'local:bright',
  }]);
  expect(base.writes).toEqual([]);
});

test('starts empty action sequences without a prefilled delay', async ({ page }) => {
  const modules = { profiles, modules: [{ id: 9, name: 'Desk Dot Key', kind: 'dot-key', profiles: [{
    profileId: 1, targetProfile: null, bindings: [{ button: 'button1', event: 'click', state: 'unconfigured' }],
  }] }] };
  const bridge = await mockBridge(page, { workspace: {
    modules,
    moduleActions: [{ moduleId: 9, profileId: 1, button: 'button1', event: 'click', supported: true, empty: true, actions: [] }],
    sceneCards: { appsLoaded: false, widgets: [], actions: [{ type: 'DELAY', label: 'Delay', fields: [{ key: 'seconds', label: 'Seconds', type: 'number', default: 1 }] }] },
  } });

  await page.goto('/?module=9');
  const update = page.getByRole('button', { name: 'Update draft', exact: true });
  const firstAction = page.getByRole('group', { name: 'Action 1', exact: true });
  await expect(update).toBeDisabled();
  await expect(firstAction).toHaveCount(0);
  await page.getByRole('button', { name: 'Add action', exact: true }).click();
  await expect(firstAction).toBeVisible();
  await expect(update).toBeEnabled();
  await firstAction.getByRole('button', { name: 'Remove action' }).click();
  await expect(firstAction).toHaveCount(0);
  await expect(update).toBeDisabled();

  await page.getByRole('navigation', { name: 'Module selection' }).getByRole('button', { name: 'CoreBAR', exact: true }).click();
  await page.getByRole('button', { name: 'Add widget · Empty slot 3', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Widget source').selectOption('scene');
  await editor.getByLabel('Display name').fill('Reading scene');
  const add = editor.getByRole('button', { name: 'Add to profile', exact: true });
  await expect(add).toBeDisabled();
  await expect(firstAction).toHaveCount(0);
  await editor.getByRole('button', { name: 'Add action', exact: true }).click();
  await expect(firstAction).toBeVisible();
  await expect(add).toBeEnabled();
  expect(bridge.writes).toEqual([]);
});

test('retains a prepared Vivo candidate after a separate read and saves with confirmation', async ({ page }) => {
  const modules = { profiles, modules: [{ id: 10, name: 'Desk Vivo', kind: 'vivo-cube', profiles: [] }] };
  const base = await mockBridge(page, { workspace: { modules } });
  const payloads: Record<string, unknown>[] = [];
  const layers = [{ id: 1, name: 'Layer 1', default: true, widgets: [] }];
  const addition = { operation: 'add', name: 'Layer 2' };
  await page.route(/\/api\/workspace\/module-preparation(?:\?.*)?$/,  (route) => route.fulfill({
    json: { modules: [{ id: 10, name: 'Desk Vivo', kind: 'vivo-cube', canPrepareVivo: true, vivo: { supported: true, layers } }] },
  }));
  await page.route('**/api/workspace/prepare-module', async (route) => {
    const input = route.request().postDataJSON() as Record<string, unknown>;
    payloads.push(input);
    if (input.operation === 'status-vivo') {
      return route.fulfill({ json: { operation: 'status-vivo', status: 'device-status', available: true, complete: true, fields: { firmwareName: { available: true, value: 'Fixture Vivo firmware' } } } });
    }
    return route.fulfill({ json: { operation: 'vivo', status: input.saveLocal ? 'local-saved' : 'unapplied', archiveBase64: 'Zml4dHVyZQ==', layers: [...layers, { id: 2, name: 'Layer 2', default: false, widgets: [] }] } });
  });

  await page.goto('/?module=10');
  await expect(page.getByLabel('New layer name')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add layer', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Layer 2', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Read device status' }).click();
  await expect(page.getByText('Fixture Vivo firmware')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Layer 2', exact: true })).toBeVisible();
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

test('only offers supported wired additions and commits the selected modules once', async ({ page }) => {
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
  const dialog = page.getByRole('dialog', { name: 'Connect module' });
  await dialog.getByRole('button', { name: 'Scan for modules' }).click();
  await expect(dialog.getByRole('checkbox', { name: /Unsupported module/ })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Add to profile' })).toBeDisabled();
  await dialog.getByRole('checkbox', { name: /Knob Key/ }).check();
  expect(payloads).toHaveLength(1);
  await dialog.getByRole('button', { name: 'Add to profile' }).click();
  await expect(dialog).toHaveCount(0);
  expect(payloads[1]).toEqual({ operation: 'add-discovered-wired', revision: initialRevision, profileId: 1, identities: ['one'], confirmLocal: true });
  expect(base.writes).toEqual([]);
});

test('reorders Vivo buttons and removes buttons and layers with binding cleanup', async ({ page }) => {
  const modules = { profiles, modules: [{ id: 10, name: 'Desk Vivo', kind: 'vivo-cube', profiles: [] }] };
  await mockBridge(page, { workspace: { modules } });
  const home = { id: 1, name: 'Home layer', default: true, widgets: [] };
  const lamp = { id: 201, name: 'Lamp' };
  const fan = { id: 202, name: 'Fan' };
  const work = { id: 2, name: 'Work layer', default: false, widgets: [lamp, fan] };
  const payloads: unknown[] = [];
  await page.route(/\/api\/workspace\/module-preparation(?:\?.*)?$/, (route) => route.fulfill({
    json: { modules: [{ id: 10, vivo: { supported: true, layers: [home, work] } }] },
  }));
  await page.route('**/api/workspace/prepare-module', (route) => {
    const input = route.request().postDataJSON();
    payloads.push(input.layerChanges);
    const change = input.layerChanges.at(-1);
    const layers = change.operation === 'reorder-buttons' ? [home, { ...work, widgets: [fan, lamp] }]
      : change.operation === 'remove-button' ? [home, { ...work, widgets: [fan] }] : [home];
    return route.fulfill({ json: { operation: 'vivo', status: 'unapplied', layers } });
  });

  await page.goto('/?module=10');
  const [buttonsBox, layersBox] = await Promise.all([
    page.getByRole('group', { name: 'Vivo buttons' }).boundingBox(),
    page.getByRole('group', { name: 'Layers', exact: true }).boundingBox(),
  ]);
  expect(layersBox!.y).toBeGreaterThanOrEqual(buttonsBox!.y + buttonsBox!.height);
  await page.getByRole('button', { name: 'Work layer', exact: true }).click();
  const tiles = page.getByRole('group', { name: 'Vivo buttons' }).getByRole('button');
  const corebar = page.getByRole('navigation', { name: 'Module selection' }).getByRole('button', { name: 'CoreBAR' });
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const heights = await tiles.evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
    const corebarBox = await corebar.boundingBox();
    expect(heights).toHaveLength(3);
    for (const height of heights) expect(height).toBeCloseTo(corebarBox!.height);
  }
  const options = page.getByRole('complementary', { name: 'Lamp' });
  await expect(options).toBeVisible();
  await options.locator('header').getByRole('button', { name: 'Move later' }).click();
  await expect(options.locator('header').getByRole('button', { name: 'Move later' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Lamp' })).toHaveAttribute('aria-pressed', 'true');
  await options.locator('header').getByRole('button', { name: 'Remove button' }).click();
  await page.getByRole('dialog', { name: 'Remove button' }).getByRole('button', { name: 'Remove button' }).click();
  await expect(page.getByRole('complementary', { name: 'Fan' })).toBeVisible();
  const layerOptions = page.getByRole('region', { name: 'Vivo Cube display' });
  await layerOptions.getByText('Layer options', { exact: true }).click();
  await expect(layerOptions.getByText(/remove matching profile bindings/i)).toHaveCount(0);
  await layerOptions.getByRole('button', { name: 'Remove layer' }).click();
  await expect(page.getByRole('complementary', { name: 'Home layer' })).toBeVisible();
  const reorder = { operation: 'reorder-buttons', layerId: 2, ids: [202, 201] };
  const remove = { operation: 'remove-button', layerId: 2, buttonId: 201 };
  expect(payloads).toEqual([[reorder], [reorder, remove], [reorder, remove, { operation: 'remove', layerId: 2 }]]);
});

test('opens Vivo button settings on mobile and keeps edits across tabs', async ({ page }) => {
  const modules = { profiles, modules: [{ id: 10, name: 'Desk Vivo', kind: 'vivo-cube', profiles: [] }] };
  await mockBridge(page, { workspace: { modules } });
  const lamp = { id: 101, name: 'Lamp', iconScalePercent: 80 };
  const home = { id: 1, name: 'Home layer', default: true, widgets: [lamp] };
  const writes: unknown[] = [];
  await page.route(/\/api\/workspace\/module-preparation(?:\?.*)?$/, (route) => route.fulfill({
    json: { modules: [{ id: 10, vivo: { supported: true, layers: [home] } }] },
  }));
  await page.route('**/api/workspace/prepare-module', (route) => {
    const input = route.request().postDataJSON();
    writes.push(input);
    const edit = input.layerChanges[0];
    return route.fulfill({ json: { operation: 'vivo', status: 'unapplied', layers: [{ ...home, widgets: [{ ...lamp, name: edit.name, iconScalePercent: edit.iconScalePercent }] }] } });
  });

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/?module=10');
  const tile = page.getByRole('group', { name: 'Vivo buttons' }).getByRole('button', { name: 'Lamp' });
  await tile.click();
  const dialog = page.getByRole('dialog', { name: 'Lamp' });
  await dialog.getByRole('button', { name: 'Close button settings' }).click();
  await expect(tile).toBeFocused();
  await tile.press('Enter');
  await dialog.getByLabel('Button name').fill('Reading light');
  await dialog.getByRole('tab', { name: 'Appearance' }).click();
  await expect(dialog.getByLabel('Image size (%)')).toHaveValue('80');
  await dialog.getByRole('slider', { name: 'Adjust icon size' }).press('ArrowRight');
  await dialog.getByRole('button', { name: 'Prepare button' }).click();
  const updated = page.getByRole('dialog', { name: 'Reading light' });
  await expect(updated.getByRole('button', { name: 'Save prepared changes' })).toBeEnabled();
  expect(writes).toEqual([{ operation: 'vivo', revision: initialRevision, moduleId: 10, profileId: 1,
    layerChanges: [{ operation: 'save-button', layerId: 1, buttonId: 101, name: 'Reading light', iconScalePercent: 81 }],
  }]);
});
