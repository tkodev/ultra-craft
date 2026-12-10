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
  await page.getByRole('button', { name: 'Move module earlier' }).click();
  await expect(navigation.getByRole('button').nth(1)).toContainText('Left Vivo');
  await expect(page.getByRole('button', { name: 'Move module earlier' })).toBeDisabled();
  await expect(navigation.getByRole('button').first()).toContainText('CoreBAR');
  expect(writes).toEqual([{ revision: initialRevision, ids: [10, 9, 11] }]);
  expect(state.bridge.writes).toEqual([]);
});

test('shows dependency blocks and confirms module removal across profiles', async ({ page }) => {
  const state = await setup(page, { moduleRemoval: [
    { moduleId: 9, scope: 'project', profileIds: [], ownedAttachmentCount: 0, allowed: false, reason: 'A temperature widget depends on this module.' },
    { moduleId: 10, scope: 'project', profileIds: [], ownedAttachmentCount: 0, allowed: true, reason: null },
  ] });
  const writes: unknown[] = [];
  await page.route('**/api/workspace/remove-module', (route) => {
    const input = route.request().postDataJSON(); writes.push(input);
    const current = state.get();
    state.set({ ...current, revision: 'removed-module', dirty: true, modules: { ...inventory, modules: inventory.modules.filter((item) => item.id !== input.moduleId) }, gatewayLocal: { pending: true, deploymentAvailable: true, modules: [{ id: 10, name: 'Left Vivo', change: 'removed' }], reason: 'Removal saved locally.' } });
    return route.fulfill({ json: state.get() });
  });
  const navigation = page.getByRole('navigation', { name: 'Module selection' });
  await navigation.getByRole('button', { name: /Desk Knob/ }).click();
  await page.getByRole('button', { name: 'Remove module', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByText('A temperature widget depends on this module.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Remove module', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await navigation.getByRole('button', { name: /Left Vivo/ }).click();
  await page.getByRole('button', { name: 'Remove module', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Remove Left Vivo?' });
  await expect(dialog.getByText(/every profile/)).toBeVisible();
  expect(writes).toEqual([]);
  await dialog.getByRole('button', { name: 'Remove module', exact: true }).click();
  await expect(navigation.getByRole('button', { name: /Left Vivo/ })).toHaveCount(0);
  await expect(page).not.toHaveURL(/module=/);
  await expect(page.getByRole('region', { name: 'Connection changes' })).toBeVisible();
  expect(writes).toEqual([{ revision: initialRevision, moduleId: 10, confirm: true }]);
});

test('refreshes cached removal checks when opening the dialog and submits the reviewed revision', async ({ page }) => {
  const blocked = { moduleId: 10, scope: 'project', profileIds: [], ownedAttachmentCount: 0, allowed: false, reason: 'Old dependency check' };
  const state = await setup(page, { moduleRemoval: [blocked] });
  await page.getByRole('navigation', { name: 'Module selection' }).getByRole('button', { name: /Left Vivo/ }).click();
  state.set({ ...state.get(), revision: 'fresh-removal-review', moduleRemoval: [{ ...blocked, allowed: true, reason: null }] });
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
  expect(writes).toEqual([{ revision: 'fresh-removal-review', moduleId: 10, confirm: true }]);
});

test('explains a failed removal check and lets the user retry without issuing a removal', async ({ page }) => {
  const state = await setup(page, { moduleRemoval: [
    { moduleId: 10, scope: 'project', profileIds: [], ownedAttachmentCount: 0, allowed: true, reason: null },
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

test('explains automatic and imported Vivo networks and checks per-module connection status', async ({ page }) => {
  await setup(page);
  await page.route('**/api/workspace/modules', (route) => route.fulfill({ json: { ...inventory, modules: inventory.modules.map((module) => ({ ...module, online: module.id === 10 })) } }));
  const navigation = page.getByRole('navigation', { name: 'Module selection' });
  await navigation.getByRole('button', { name: /Left Vivo/ }).click();
  await expect(page.getByText('Automatic · CoreBAR hotspot')).toBeVisible();
  await expect(page.getByText(/No separate Wi-Fi setup is needed/)).toBeVisible();
  await page.getByRole('button', { name: 'Check connections' }).click();
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  await navigation.getByRole('button', { name: /Right Vivo/ }).click();
  await expect(page.getByText('Custom Wi-Fi from imported configuration')).toBeVisible();
  await expect(page.getByText('Studio network')).toBeVisible();
  await expect(page.getByText('Disconnected', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('requires a separate gateway confirmation and physical verification after applying', async ({ page }) => {
  const state = await setup(page, { automation: { phase: 'ready', dirty: true, authorityConfirmed: true }, gatewayLocal: { pending: true, deploymentAvailable: true, modules: [{ id: 10, name: 'Left Vivo', kind: 'vivo-cube', change: 'added' }], reason: 'Connect the added Vivo.' } });
  const writes: unknown[] = [];
  await page.route('**/api/workspace/prepare-module', (route) => {
    const input = route.request().postDataJSON(); writes.push(input);
    const current = state.get();
    state.set(input.operation === 'verify-gateway' ? { ...current, phase: 'ready', gatewayLocal: { pending: false, modules: [], reason: null }, gatewayDeployment: null } : { ...current, phase: 'recovery-required', gatewayDeployment: { phase: 'verification-required', direction: 'apply', verificationId: 'gateway-check', inventoryMatched: true, canRecheck: true, exactReadbackAvailable: false, reason: 'Check the connected modules.' } });
    return route.fulfill({ json: { status: input.operation === 'verify-gateway' ? 'gateway-verified' : 'gateway-deployment', revision: state.get().revision, gatewayLocal: state.get().gatewayLocal, gatewayDeployment: state.get().gatewayDeployment } });
  });
  const panel = page.getByRole('region', { name: 'Connection changes' });
  await expect(panel.getByRole('button', { name: 'Apply connections' })).toBeDisabled();
  await panel.getByRole('checkbox').check();
  await panel.getByRole('button', { name: 'Apply connections' }).click();
  await expect(panel.getByRole('button', { name: 'Confirm connections' })).toBeDisabled();
  await panel.getByRole('checkbox').check();
  await panel.getByRole('button', { name: 'Confirm connections' }).click();
  await expect(panel).toBeHidden();
  expect(writes).toEqual([
    { operation: 'apply-gateway', revision: initialRevision, confirm: true, authorityConfirmed: true },
    { operation: 'verify-gateway', revision: initialRevision, confirm: true, authorityConfirmed: true, verificationId: 'gateway-check', modulesVerified: true },
  ]);
});

test('keeps sealed gateway recovery available after the source changes', async ({ page }) => {
  await setup(page, { sourceChanged: true, phase: 'recovery-required', gatewayDeployment: {
    phase: 'recovery-required', direction: 'apply', verificationId: 'interrupted-gateway', inventoryMatched: false,
    canRecheck: true, exactReadbackAvailable: false, reason: 'Recheck or restore the previous gateway.',
  } });
  const writes: unknown[] = [];
  await page.route('**/api/workspace/prepare-module', (route) => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { status: 'gateway-deployment' } });
  });
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  const review = page.getByRole('dialog');
  await expect(review.getByRole('button', { name: 'Restore last applied configuration' })).toHaveCount(0);
  await review.getByRole('link', { name: 'Manage module connections' }).click();
  const connections = page.getByRole('region', { name: 'Connection changes' });
  await expect(connections.getByRole('button', { name: 'Confirm connections' })).toBeDisabled();
  await connections.getByRole('button', { name: 'Recheck connection status' }).click();
  await connections.getByRole('button', { name: 'Restore previous connections' }).click();
  const dialog = page.getByRole('dialog', { name: 'Restore previous connections' });
  expect(writes).toHaveLength(1);
  await dialog.getByRole('button', { name: 'Restore previous connections' }).click();
  await expect(dialog).toBeHidden();
  expect(writes).toEqual([
    { operation: 'recheck-gateway', revision: initialRevision, confirm: true, authorityConfirmed: true, verificationId: 'interrupted-gateway' },
    { operation: 'restore-gateway', revision: initialRevision, confirm: true, authorityConfirmed: true, verificationId: 'interrupted-gateway' },
  ]);
});
