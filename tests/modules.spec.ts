import { expect, test, type Page } from '@playwright/test';
import { initialRevision, mockBridge } from './bridge-fixture';

const inventory = {
  profiles: [{ id: 1, name: 'Studio' }],
  modules: [
    { id: 9, name: 'Desk Knob', kind: 'knob-key', profiles: [] },
    { id: 10, name: 'Left Vivo', kind: 'vivo-cube', profiles: [], connection: { mode: 'automatic' as const, ssid: null } },
    { id: 11, name: 'Right Vivo', kind: 'vivo-cube', profiles: [], connection: { mode: 'custom' as const, ssid: 'Studio network' } },
  ],
};

async function setup(page: Page, extra: Record<string, unknown> = {}) {
  const bridge = await mockBridge(page, { workspace: { modules: inventory, appliedModules: inventory, ...extra } });
  await page.route('**/api/workspace/module-preparation', (route) => route.fulfill({ json: { modules: [] } }));
  await page.goto('/');
  let workspace = await page.evaluate(async () => (await fetch('/api/workspace')).json());
  await page.route('**/api/workspace', (route) => route.fulfill({ json: workspace }));
  return { bridge, get: () => workspace, set: (next: typeof workspace) => { workspace = next; } };
}

test('reorders modules across profiles while preserving each profile’s membership', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const modules = { ...inventory, modules: [inventory.modules[0], inventory.modules[2], inventory.modules[1]] };
  const state = await setup(page, { modules, profileModules: [{ profileId: 1, moduleIds: [9, 10] }, { profileId: 2, moduleIds: [9, 11, 10] }] });
  const writes: unknown[] = [];
  await page.route('**/api/workspace/reorder-modules', (route) => {
    const input = route.request().postDataJSON();
    writes.push(input);
    const current = state.get();
    state.set({ ...current, revision: 'reordered-modules', dirty: true,
      modules: { ...inventory, modules: [inventory.modules[1], inventory.modules[2], inventory.modules[0]] },
      profileModules: [{ profileId: 1, moduleIds: [10, 9] }, { profileId: 2, moduleIds: [10, 11, 9] }],
    });
    return route.fulfill({ json: state.get() });
  });
  const navigation = page.getByRole('navigation', { name: 'Module selection' });
  await navigation.getByRole('button', { name: /Left Vivo/ }).click();
  const display=page.getByRole('region', {name:'Vivo Cube display',exact:true});
  await expect(display.getByRole('heading', { name: 'Customize', exact: true })).toBeVisible();
  await expect(display.locator('header').first()).toHaveCSS('border-bottom-width', '1px');
  await expect(display.locator('header').first().getByText('Widgets', { exact: true })).toHaveCount(0);
  await expect(display.getByRole('button', { name: 'Remove module', exact: true })).toHaveCount(0);
  const options = page.getByRole('complementary', { name: 'Left Vivo' });
  const header = options.locator('header');
  await expect(header.getByRole('button', { name: 'Remove module', exact: true })).toBeVisible();
  await expect(header.getByRole('button', { name: 'Move module earlier' })).toBeEnabled();
  await expect(navigation.getByRole('button', { name: 'Left Vivo' }).getByText('CoreBAR hotspot', { exact: true })).toBeVisible();
  await expect(header.getByText('CoreBAR hotspot', { exact: true })).toHaveCount(0);
  const [nameField, renameButton] = await Promise.all([
    options.getByRole('textbox', { name: 'Module name' }).boundingBox(),
    options.getByRole('button', { name: 'Rename module' }).boundingBox(),
  ]);
  expect(renameButton!.y).toBeGreaterThanOrEqual(nameField!.y + nameField!.height);
  const [modulesCard, optionsCard] = await Promise.all([
    page.getByRole('region', { name: 'Modules', exact: true }).boundingBox(),
    options.boundingBox(),
  ]);
  expect(optionsCard!.x).toBeGreaterThanOrEqual(modulesCard!.x + modulesCard!.width);
  expect(optionsCard!.y).toBeCloseTo(modulesCard!.y);
  expect(optionsCard!.height).toBeCloseTo(modulesCard!.height);
  await expect(page.getByRole('heading', {name:'Vivo Cube display',exact:true})).toHaveCount(0);
  await page.getByRole('button', { name: 'Move module earlier' }).click();
  await expect(navigation.getByRole('button').nth(1)).toContainText('Left Vivo');
  await expect(page.getByRole('button', { name: 'Move module earlier' })).toBeDisabled();
  await expect(navigation.getByRole('button').first()).toContainText('CoreBAR');
  await expect(navigation.getByRole('button', { name: 'Right Vivo' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit profile Workshop', exact: true }).click();
  await expect(navigation.getByRole('button')).toHaveText(['CoreBARWidgets', /Left Vivo/, /Right Vivo/, /Desk Knob/, 'Connect module']);
  expect(writes).toEqual([{ revision: initialRevision, profileId: 1, ids: [10, 9] }]);
  expect(state.bridge.writes).toEqual([]);
});

test('removes and adds a module locally for the selected profile only', async ({ page }) => {
  const profileModules = [{ profileId: 1, moduleIds: [9, 10, 11] }, { profileId: 2, moduleIds: [9, 10, 11] }];
  const state = await setup(page, { profileModules, appliedProfileModules: profileModules, profileModuleRemoval: [
    { moduleId: 9, scope: 'profile', profileId: 1, removedWidgetIds: [], allowed: false, reason: 'The active module state needs recovery.' },
    { moduleId: 10, scope: 'profile', profileId: 1, removedWidgetIds: [11], allowed: true, reason: null },
    { moduleId: 10, scope: 'profile', profileId: 2, removedWidgetIds: [], allowed: false, reason: 'Workshop module dependency.' },
  ] });
  const writes: unknown[] = [];
  const hardwareWrites: unknown[] = [];
  await page.route('**/api/workspace/prepare-module', (route) => {
    const input = route.request().postDataJSON();
    hardwareWrites.push(input);
    if (input.operation === 'discover-wired') return route.fulfill({ json: { complete: true, stopped: true, modules: [
      { moduleId: 10, identity: 'left-vivo', kind: 'vivo-cube', address: 10, identityMatches: true },
      { moduleId: 11, identity: 'right-vivo', kind: 'vivo-cube', address: 11, identityMatches: true },
    ] } });
    state.set({ ...state.get(), revision: 'included-module', profileModules });
    return route.fulfill({ json: { added: [{ id: 10 }] } });
  });
  await page.route('**/api/workspace/remove-module', (route) => {
    const input = route.request().postDataJSON(); writes.push(input);
    const current = state.get();
    state.set({ ...current, revision: 'removed-module', dirty: true, profileModules: [{ profileId: 1, moduleIds: [9, 11] }, profileModules[1]] });
    return route.fulfill({ json: state.get() });
  });
  const navigation = page.getByRole('navigation', { name: 'Module selection' });
  await navigation.getByRole('button', { name: /Desk Knob/ }).click();
  await page.getByRole('button', { name: 'Remove module', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByText('The active module state needs recovery.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Remove module', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await navigation.getByRole('button', { name: /Left Vivo/ }).click();
  await page.getByRole('button', { name: 'Remove module', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Remove Left Vivo?' });
  await expect(dialog.getByText(/from “Studio”/)).toBeVisible();
  await expect(dialog.getByText('Studio clock')).toBeVisible();
  expect(writes).toEqual([]);
  await dialog.getByRole('button', { name: 'Remove module', exact: true }).click();
  await expect(navigation.getByRole('button', { name: /Left Vivo/ })).toHaveCount(0);
  await expect(page).not.toHaveURL(/module=/);
  await expect(page.getByRole('region', { name: 'Connection changes' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Rename profile Studio', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Edit profile Workshop', exact: true }).click();
  await expect(navigation.getByRole('button', { name: /Left Vivo/ })).toBeVisible();
  await page.getByRole('button', { name: 'Edit profile Studio', exact: true }).click();
  await expect(navigation.getByRole('button', { name: /Left Vivo/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Connect module', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Connect module' });
  await expect(dialog.getByText(/saved module/i)).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Scan for modules' }).click();
  await expect(dialog.getByRole('checkbox', { name: /Right Vivo/ })).toHaveCount(0);
  await dialog.getByRole('checkbox', { name: /Left Vivo/ }).check();
  await dialog.getByRole('button', { name: 'Add to profile' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(navigation.getByRole('button', { name: /Left Vivo/ })).toHaveAttribute('aria-current', 'true');
  expect(writes).toEqual([
    { revision: initialRevision, profileId: 1, moduleId: 10, confirm: true },
  ]);
  expect(hardwareWrites).toEqual([
    { revision: 'removed-module', operation: 'discover-wired' },
    { revision: 'removed-module', profileId: 1, operation: 'add-discovered-wired', identities: ['left-vivo'], confirmLocal: true },
  ]);
  expect(state.bridge.writes).toEqual([]);
});

test('refreshes cached removal checks when opening the dialog and submits the reviewed revision', async ({ page }) => {
  const blocked = { moduleId: 10, scope: 'profile', profileId: 1, removedWidgetIds: [], allowed: false, reason: 'Old dependency check' };
  const state = await setup(page, { profileModuleRemoval: [blocked] });
  await page.getByRole('navigation', { name: 'Module selection' }).getByRole('button', { name: /Left Vivo/ }).click();
  state.set({ ...state.get(), revision: 'fresh-removal-review', profileModuleRemoval: [{ ...blocked, allowed: true, reason: null }] });
  const writes: unknown[] = [];
  await page.route('**/api/workspace/remove-module', (route) => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: state.get() });
  });
  await page.getByRole('button', { name: 'Remove module', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Remove Left Vivo?' });
  await expect(dialog.getByRole('button', { name: 'Remove module', exact: true })).toBeEnabled();
  await expect(dialog.getByText('Old dependency check')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Remove module', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([{ revision: 'fresh-removal-review', profileId: 1, moduleId: 10, confirm: true }]);
});

test('explains a failed removal check and lets the user retry without issuing a removal', async ({ page }) => {
  const state = await setup(page, { profileModuleRemoval: [
    { moduleId: 10, scope: 'profile', profileId: 1, removedWidgetIds: [], allowed: true, reason: null },
  ] });
  await page.getByRole('navigation', { name: 'Module selection' }).getByRole('button', { name: /Left Vivo/ }).click();
  let fail = true;
  await page.route('**/api/workspace', (route) => fail
    ? route.fulfill({ status: 503, json: { error: 'Temporary fixture failure' } })
    : route.fulfill({ json: state.get() }));
  await page.getByRole('button', { name: 'Remove module', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Remove Left Vivo?' });
  await expect(dialog.getByRole('alert')).toContainText('Could not check module dependencies');
  await expect(dialog.getByRole('button', { name: 'Remove module', exact: true })).toBeDisabled();
  fail = false;
  await dialog.getByRole('button', { name: 'Check again' }).click();
  await expect(dialog.getByRole('button', { name: 'Remove module', exact: true })).toBeEnabled();
  expect(state.bridge.writes).toEqual([]);
});

test('distinguishes wired connections from automatic, imported and unknown Vivo Wi-Fi', async ({ page }) => {
  const connections = { ...inventory, modules: [...inventory.modules,
    { id: 12, name: 'Spare Vivo', kind: 'vivo-cube', profiles: [], connection: { mode: 'unknown' as const, ssid: null } },
  ] };
  await mockBridge(page, { workspace: { modules: connections, appliedModules: connections } });
  await page.route('**/api/workspace/module-preparation*', (route) => route.fulfill({ json: { modules: [] } }));
  let reads = 0;
  let showNewStatus = false;
  await page.route('**/api/workspace/modules', (route) => {
    reads += 1;
    if (reads === 2) return route.fulfill({ json: { profiles: [], modules: [], deferred: true } });
    return route.fulfill({ json: { ...connections, modules: connections.modules.map((module) => ({ ...module, online: module.id === (showNewStatus ? 11 : 10) })) } });
  });
  await page.goto('/?module=10');
  const navigation = page.getByRole('navigation', { name: 'Module selection' });
  await expect(page.getByText('CoreBAR hotspot', { exact: true })).toBeVisible();
  const left = navigation.getByRole('button', { name: 'Left Vivo' });
  const right = navigation.getByRole('button', { name: 'Right Vivo' });
  const connectionPill = left.getByText('CoreBAR hotspot', { exact: true });
  const profilePill = page.getByRole('navigation', { name: 'Select profile' }).getByText('Default', { exact: true });
  await expect(connectionPill).toHaveAttribute('data-slot', 'badge');
  await expect(profilePill).toHaveAttribute('data-slot', 'badge');
  const [connectionBox, profileBox] = await Promise.all([connectionPill.boundingBox(), profilePill.boundingBox()]);
  expect(connectionBox!.height).toBeCloseTo(profileBox!.height);
  await expect(left).toHaveAccessibleDescription('Online CoreBAR hotspot');
  await expect(right).toHaveAccessibleDescription('Offline Imported Wi-Fi');
  await expect.poll(() => reads, { timeout: 5_000 }).toBeGreaterThanOrEqual(2);
  await expect(left).toHaveAccessibleDescription('Online CoreBAR hotspot');
  showNewStatus = true;
  await expect(right).toHaveAccessibleDescription('Online Imported Wi-Fi', { timeout: 5_000 });
  await expect(left).toHaveAccessibleDescription('Offline CoreBAR hotspot');
  await navigation.getByRole('button', { name: 'Right Vivo' }).click();
  await expect(page.getByText('Imported Wi-Fi', { exact: true })).toBeVisible();
  await expect(page.getByText('Studio network', { exact: true })).toHaveCount(0);
  await navigation.getByRole('button', { name: 'Spare Vivo' }).click();
  await expect(page.getByText('Unknown Wi-Fi mode', { exact: true })).toBeVisible();
  await navigation.getByRole('button', { name: /Desk Knob/ }).click();
  await expect(page.getByText('Q Link', { exact: true })).toBeVisible();
  await expect(left.getByText('CoreBAR hotspot', { exact: true })).toBeVisible();
});

test('module previews and selected controls work at desktop and mobile widths', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await setup(page);
  const modules = page.getByRole('region', { name: 'Modules', exact: true });
  const navigation = modules.getByRole('navigation', { name: 'Module selection' });
  const corebar = navigation.getByRole('button', { name: 'CoreBAR', exact: true });
  const knob = navigation.getByRole('button', { name: 'Desk Knob', exact: true });
  const add = navigation.getByRole('button', { name: 'Connect module', exact: true });
  const layout = page.getByRole('region', { name: 'Customize' });
  const profiles = page.getByRole('navigation', { name: 'Select profile' });
  async function expectTileShapes(size: number) {
    const tiles = await navigation.getByRole('button').evaluateAll((buttons) => buttons.map((button) => {
      const { width, height, top, bottom } = button.getBoundingClientRect();
      const label = button.getAttribute('aria-label');
      const contentTop = button.firstElementChild?.getBoundingClientRect().top ?? top;
      const contentBottom = button.lastElementChild?.getBoundingClientRect().bottom ?? bottom;
      return { label, width, height, topSpace: contentTop - top, bottomSpace: bottom - contentBottom };
    }));
    expect(tiles.length).toBeGreaterThan(1);
    for (const { label, width, height, topSpace, bottomSpace } of tiles) {
      expect(Math.abs(height - size), label ?? undefined).toBeLessThan(1);
      expect(Math.abs(width - (label === 'CoreBAR' ? size * 2 + 8 : size)), label ?? undefined).toBeLessThan(1);
      if (label) expect(Math.abs(topSpace - bottomSpace), label).toBeLessThan(1);
    }
    for (const picker of [profiles, layout]) {
      const heights = await picker.getByRole('button').evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
      expect(heights.length).toBeGreaterThan(1);
      for (const height of heights) expect(Math.abs(height - size)).toBeLessThan(1);
    }
  }
  await expect(corebar).toHaveAttribute('aria-current', 'true');
  await expect(layout.locator('header')).toHaveCSS('border-bottom-width', '1px');
  await expect(modules.locator('header')).toHaveCSS('border-bottom-width', '1px');
  await expect(navigation.getByRole('list')).toHaveCSS('border-top-width', '0px');
  const corebarOptions = page.getByRole('complementary', { name: 'CoreBAR', exact: true });
  await expect(corebarOptions.getByText('2/5 slots', { exact: true })).toHaveCount(0);
  await expect(corebarOptions.getByRole('link', { name: 'Hardware settings' })).toHaveAttribute('href', '/devices#hardware-settings');
  const [desktopModules, desktopOptions] = await Promise.all([modules.boundingBox(), corebarOptions.boundingBox()]);
  expect(desktopOptions!.x).toBeGreaterThanOrEqual(desktopModules!.x + desktopModules!.width);
  expect(desktopOptions!.y).toBeCloseTo(desktopModules!.y);
  expect(desktopOptions!.height).toBeCloseTo(desktopModules!.height);
  await expectTileShapes(145.6);
  await page.screenshot({ path: testInfo.outputPath('module-canvas-desktop.png'), fullPage: true });

  await page.setViewportSize({ width: 375, height: 820 });
  await expectTileShapes(124.8);
  const [mobileModules, mobileOptions] = await Promise.all([modules.boundingBox(), corebarOptions.boundingBox()]);
  expect(mobileOptions!.x).toBeCloseTo(mobileModules!.x);
  expect(mobileOptions!.y).toBeGreaterThanOrEqual(mobileModules!.y + mobileModules!.height);
  await knob.focus();
  await page.keyboard.press('Enter');
  await expect(knob).toHaveAttribute('aria-current', 'true');
  await expect(page).toHaveURL(/module=9/);
  const editor = page.getByRole('region', { name: 'Desk Knob', exact: true });
  await expect(editor.getByRole('heading', { name: 'Customize', exact: true })).toBeVisible();
  await expect(editor.locator('header').first()).toHaveCSS('border-bottom-width', '1px');
  await expect(editor.locator('header').first().getByText('Actions', { exact: true })).toHaveCount(0);
  const options = page.getByRole('complementary', { name: 'Desk Knob' });
  await expect(options.getByRole('button', { name: 'Remove module' })).toBeVisible();
  await expect(corebarOptions).toHaveCount(0);
  const [modulesCard, optionsCard, editorCard] = await Promise.all([modules.boundingBox(), options.boundingBox(), editor.boundingBox()]);
  expect(optionsCard!.x).toBeCloseTo(modulesCard!.x);
  expect(optionsCard!.y).toBeGreaterThanOrEqual(modulesCard!.y + modulesCard!.height);
  expect(editorCard!.y).toBeGreaterThanOrEqual(optionsCard!.y + optionsCard!.height);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
  await page.screenshot({ path: testInfo.outputPath('module-canvas-mobile.png'), fullPage: true });

  await add.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Connect module' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(add).toBeFocused();
  await corebar.click();
  await expect(corebar).toHaveAttribute('aria-current', 'true');
  await expect(page).not.toHaveURL(/module=/);
});

test('only offers module-backed widgets for modules in the editing profile', async ({ page }) => {
  const sensors = [
    { id: 12, name: 'Desk Sense', kind: 'sense-cube', profiles: [] },
    { id: 13, name: 'Spare Sense', kind: 'sense-cube', profiles: [] },
  ];
  const state = await setup(page, {
    modules: { ...inventory, modules: sensors },
    profileModules: [{ profileId: 1, moduleIds: [12] }, { profileId: 2, moduleIds: [] }],
    widgetCatalog: [{
      type: 'SENSE_CUBE_TEMP', name: 'Temperature sensor', slots: 1,
      fields: [{ key: 'uid', label: 'Sense Cube', type: 'select', required: true,
        options: sensors.map((module) => ({ value: String(module.id), label: module.name })) }],
    }],
  });
  const addWidget = page.getByRole('button', { name: /Add widget · Empty slot/ }).first();
  const dialog = page.getByRole('dialog', { name: 'Add a native widget' });

  await addWidget.click();
  await expect(dialog.getByRole('combobox', { name: 'Sense Cube' }).getByRole('option')).toHaveText(['Desk Sense']);
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  await page.getByRole('button', { name: 'Edit profile Workshop', exact: true }).click();
  await addWidget.click();
  await expect(dialog.getByRole('option', { name: /Temperature sensor/ })).toHaveCount(0);
  expect(state.bridge.writes).toEqual([]);
});
