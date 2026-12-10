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

test('reorders modules without adding a second CoreBAR or changing identities', async ({ page }) => {
  const state = await setup(page);
  const writes: unknown[] = [];
  await page.route('**/api/workspace/reorder-modules', (route) => {
    const input = route.request().postDataJSON();
    writes.push(input);
    const current = state.get();
    state.set({ ...current, revision: 'reordered-modules', dirty: true, modules: { ...inventory, modules: input.ids.map((id: number) => inventory.modules.find((module) => module.id === id)) } });
    return route.fulfill({ json: state.get() });
  });
  const navigation = page.getByRole('navigation', { name: 'Module selection' });
  await navigation.getByRole('button', { name: /Left Vivo/ }).click();
  const display=page.getByRole('region', {name:'Vivo Cube display',exact:true});
  await expect(display.getByRole('heading', {name:'Widgets',exact:true})).toBeVisible();
  await expect(display.getByRole('button', {name:'Remove module',exact:true})).toBeVisible();
  await expect(page.getByRole('heading', {name:'Vivo Cube display',exact:true})).toHaveCount(0);
  await page.getByRole('button', { name: 'Move module earlier' }).click();
  await expect(navigation.getByRole('button').nth(1)).toContainText('Left Vivo');
  await expect(page.getByRole('button', { name: 'Move module earlier' })).toBeDisabled();
  await expect(navigation.getByRole('button').first()).toContainText('CoreBAR');
  expect(writes).toEqual([{ revision: initialRevision, profileId: 1, ids: [10, 9, 11] }]);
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
  await page.route('**/api/workspace/prepare-module', (route) => { hardwareWrites.push(route.request().postDataJSON()); return route.fulfill({ json: {} }); });
  await page.route('**/api/workspace/remove-module', (route) => {
    const input = route.request().postDataJSON(); writes.push(input);
    const current = state.get();
    state.set({ ...current, revision: 'removed-module', dirty: true, profileModules: [{ profileId: 1, moduleIds: [9, 11] }, profileModules[1]] });
    return route.fulfill({ json: state.get() });
  });
  await page.route('**/api/workspace/include-module', (route) => {
    writes.push(route.request().postDataJSON());
    state.set({ ...state.get(), revision: 'included-module', profileModules });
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
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Edit profile Workshop' }).click();
  await expect(navigation.getByRole('button', { name: /Left Vivo/ })).toBeVisible();
  await page.getByRole('button', { name: 'Edit profile Studio' }).click();
  await expect(navigation.getByRole('button', { name: /Left Vivo/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Connect module', exact: true }).click();
  await page.getByRole('dialog', { name: 'Connect module' }).getByRole('button', { name: 'Add Left Vivo to profile' }).click();
  await expect(navigation.getByRole('button', { name: /Left Vivo/ })).toHaveAttribute('aria-current', 'true');
  expect(writes).toEqual([
    { revision: initialRevision, profileId: 1, moduleId: 10, confirm: true },
    { revision: 'removed-module', profileId: 1, moduleId: 10, confirm: true },
  ]);
  expect(hardwareWrites).toEqual([]);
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
  await setup(page, { modules: connections });
  await page.route('**/api/workspace/modules', (route) => route.fulfill({ json: { ...connections, modules: connections.modules.map((module) => ({ ...module, online: module.id === 10 })) } }));
  const navigation = page.getByRole('navigation', { name: 'Module selection' });
  await navigation.getByRole('button', { name: /Left Vivo/ }).click();
  await expect(page.getByText('CoreBAR hotspot', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Check connections' }).click();
  await expect(page.getByText('Last check: 1 of 4 modules connected')).toBeVisible();
  await navigation.getByRole('button', { name: 'Right Vivo' }).click();
  await expect(page.getByText('Imported Wi-Fi', { exact: true })).toBeVisible();
  await expect(page.getByText('Studio network', { exact: true })).toHaveCount(0);
  await navigation.getByRole('button', { name: 'Spare Vivo' }).click();
  await expect(page.getByText('Unknown Wi-Fi mode', { exact: true })).toBeVisible();
  await navigation.getByRole('button', { name: /Desk Knob/ }).click();
  await expect(page.getByText('Q Link', { exact: true })).toBeVisible();
  await expect(page.getByText('CoreBAR hotspot', { exact: true })).toHaveCount(0);
});

test('module previews and selected controls work at desktop and mobile widths', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await setup(page);
  const modules = page.getByRole('region', { name: 'Modules', exact: true });
  const navigation = modules.getByRole('navigation', { name: 'Module selection' });
  const corebar = navigation.getByRole('button', { name: 'CoreBAR', exact: true });
  const knob = navigation.getByRole('button', { name: 'Desk Knob', exact: true });
  const add = navigation.getByRole('button', { name: 'Connect module', exact: true });
  await expect(corebar).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('heading', { name: 'CoreBAR layout' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('module-canvas-desktop.png'), fullPage: true });

  await page.setViewportSize({ width: 375, height: 820 });
  await knob.focus();
  await page.keyboard.press('Enter');
  await expect(knob).toHaveAttribute('aria-current', 'true');
  await expect(page).toHaveURL(/module=9/);
  const editor = page.getByRole('region', { name: 'Desk Knob', exact: true });
  await expect(editor.getByRole('heading', { name: 'Actions' })).toBeVisible();
  await expect(editor.getByRole('button', { name: 'Remove module' })).toBeVisible();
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

test('saves pending module changes locally without a device write', async ({ page }) => {
  const state = await setup(page, { gatewayLocal: { pending: true, deploymentAvailable: true, modules: [{ id: 10, name: 'Left Vivo', change: 'added' }], reason: 'Fixture module changes.' } });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Draft saved locally. CoreBAR is unchanged.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(state.bridge.writes).toEqual([{ path: '/api/workspace/save-draft', method: 'POST', body: { revision: initialRevision, profileId: 1 } }]);
});

test('prevents concurrent editing and reports a failed local Save inline', async ({ page }) => {
  await setup(page);
  let finish!: () => void;
  const response = new Promise<void>((resolve) => { finish = resolve; });
  let started = false;
  await page.route('**/api/workspace/save-draft', async (route) => {
    started = true;
    await response;
    await route.fulfill({ status: 409, json: { error: 'Fixture save stopped.' } });
  });
  try {
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => started).toBe(true);
    await expect(page.getByRole('button', { name: 'Saving…', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Options', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Sync to device', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Edit profile Workshop', exact: true })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } finally { finish(); }
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Fixture save stopped.');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
});
