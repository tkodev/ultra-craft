import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { deploymentFailure, initialRevision, mockBridge, staleRevisionMessage } from './bridge-fixture';
import type { ProfileSync } from '../packages/api/src/index';

async function capture(page: Page, name: string, fullPage = true) {
  await page.addStyleTag({ content: 'nextjs-portal { visibility: hidden; }' });
  await page.screenshot({
    path: fileURLToPath(new URL(`../artifacts/redesign-qa/${name}.png`, import.meta.url)),
    fullPage,
    animations: 'disabled',
  });
}

const observedProfiles: ProfileSync = {
  revision: initialRevision,
  deviceRevision: 'fixture-device-profiles',
  checkedAt: '2026-12-10T15:00:00.000Z',
  profiles: [{ id: 'profile_1', name: 'Studio on CoreBAR' }, { id: 'profile_9', name: 'Device-only office' }],
  activeProfileId: 'profile_1',
  changes: [
    { id: 'profile_1', kind: 'renamed', deviceName: 'Studio on CoreBAR', localName: 'Studio' },
    { id: 'profile_2', kind: 'added', deviceName: null, localName: 'Workshop' },
    { id: 'profile_9', kind: 'removed', deviceName: 'Device-only office', localName: null },
  ],
};

test('switches editor profiles through the URL without sending a device command', async ({ page }) => {
  const bridge = await mockBridge(page);

  await page.goto('/');
  const studio = page.getByRole('button', { name: 'Edit profile Studio', exact: true });
  const workshop = page.getByRole('button', { name: 'Edit profile Workshop', exact: true });
  await expect(studio).toHaveAttribute('aria-pressed', 'true');
  await expect(studio.locator('[title="Draft layout diagram"]')).toHaveCount(0);
  await expect(page.getByRole('button', {name:'Import configuration',exact:true})).toHaveCount(0);
  const libraryHeader=page.getByRole('region', {name:'Profile library'}).locator('header').first();
  const editingSection = page.getByRole('region', { name: 'Studio', exact: true });
  const editingHeader = editingSection.locator('[data-slot="heading"]').first();
  await expect(libraryHeader).toHaveAttribute('data-slot', 'heading');
  await expect(libraryHeader).toHaveCSS('border-top-width', '1px');
  await expect(editingHeader).toHaveCSS('border-top-width', '1px');
  await expect(editingSection).toHaveCSS('border-top-width', '0px');
  await expect(page.getByRole('heading', { name: 'Profile library', exact: true })).toHaveCSS('font-size', await page.getByRole('heading', { name: 'Studio', exact: true }).evaluate(element => getComputedStyle(element).fontSize));
  await expect(libraryHeader.getByRole('button', {name:'New profile',exact:true})).toBeVisible();
  await expect(libraryHeader.getByRole('button', {name:'Sync to device',exact:true})).toBeVisible();
  await expect(page.getByRole('button', { name: /Studio clock/ })).toBeVisible();
  await capture(page, 'configure-desktop');

  await workshop.click();
  await expect(page).toHaveURL(/\?profile=2$/);
  await expect(page.getByRole('button', { name: /Workshop timer/ })).toBeVisible();

  await page.getByRole('link', { name: 'Profiles', exact: true }).click();
  await expect(page).toHaveURL(/\/profiles\?profile=2$/);
  await expect(page.getByText('Sample configuration')).toHaveCount(0);
  await capture(page, 'profiles-desktop');
  await studio.click();
  await expect(page).toHaveURL(/\?profile=1$/);
  await expect(studio).toHaveAttribute('aria-pressed', 'true');
  expect(bridge.writes).toEqual([]);
  expect(bridge.unexpected).toEqual([]);
});

test('observes the device library without importing device-only profiles or changing the editor', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: { profileChanges: [
    { profileId: 1, widgetsChanged: true, modulesChanged: false, bindingsChanged: false },
  ] } });
  let reads = 0;
  await page.route('**/api/workspace/profile-sync', (route) => {
    reads++;
    return route.fulfill({ json: observedProfiles });
  });
  await page.goto('/profiles?profile=2');
  const studio = page.getByRole('button', { name: 'Edit profile Studio', exact: true });
  const workshop = page.getByRole('button', { name: 'Edit profile Workshop', exact: true });
  await expect(workshop).toHaveAttribute('aria-pressed', 'true');
  expect(reads).toBe(0);
  await expect(studio.getByText('Not synced')).toBeVisible();
  await expect(studio.getByText('Active on device')).toHaveCount(0);

  await page.getByRole('button', { name: 'Sync from device', exact: true }).click();
  await expect(studio.getByText('Active on device')).toBeVisible();
  await expect(studio.getByText('Device name “Studio on CoreBAR”')).toBeVisible();
  await expect(workshop.getByText('Local only')).toBeVisible();
  await expect(workshop).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: 'Device only' }).getByText('Device-only office')).toBeVisible();
  await expect(page.getByRole('button', { name: /Edit profile Device-only office/ })).toHaveCount(0);
  expect(reads).toBe(1);
  expect(bridge.writes).toEqual([]);
  await capture(page, 'profiles-sync-desktop');
  await page.setViewportSize({ width: 375, height: 825 });
  await capture(page, 'profiles-sync-mobile');
});

test('reviews library replacement, including other local drafts, and sends the reviewed device revision', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: { profileChanges: [
    { profileId: 1, widgetsChanged: false, modulesChanged: false, bindingsChanged: false },
    { profileId: 2, widgetsChanged: true, modulesChanged: false, bindingsChanged: true },
  ] } });
  let reads = 0;
  await page.route('**/api/workspace/profile-sync', (route) => {
    reads++;
    return route.fulfill({ json: { ...observedProfiles, activeProfileId: null } });
  });
  await page.goto('/profiles');
  await page.getByRole('button', { name: 'Sync to device', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Sync profile library to CoreBAR' });
  await expect(dialog.getByText('Remove Device-only office', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Rename “Studio on CoreBAR” to “Studio”', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Add Workshop', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Updated widget layout', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Updated module setup', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Sync all profiles', exact: true })).toBeDisabled();
  expect(reads).toBe(1);
  expect(bridge.writes).toEqual([]);
  await capture(page, 'profile-library-review-desktop', false);
  await page.setViewportSize({ width: 375, height: 825 });
  await capture(page, 'profile-library-review-mobile', false);
  await dialog.getByRole('button', { name: 'Sync all and apply', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveText('Configuration applied.');
  expect(bridge.writes).toEqual([{ path: '/api/workspace/deploy', method: 'POST', body: { profileId: 1, scope: 'library', revision: initialRevision, deviceRevision: observedProfiles.deviceRevision, authorityConfirmed: true } }]);
});

test('syncs profile contents without selecting another profile when the device list matches', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: { profileChanges: [
    { profileId: 1, widgetsChanged: false, modulesChanged: false, bindingsChanged: true },
  ] } });
  await page.route('**/api/workspace/profile-sync', (route) => route.fulfill({ json: {
    ...observedProfiles,
    profiles: [{ id: 'profile_1', name: 'Studio' }, { id: 'profile_2', name: 'Workshop' }],
    changes: [],
  } }));
  await page.goto('/profiles?profile=2');
  await page.getByRole('button', { name: 'Sync to device', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Sync profile library to CoreBAR' });
  await expect(dialog.getByText('Profile names and IDs match.', { exact: false })).toBeVisible();
  await expect(dialog.getByText('Updated module setup', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Sync all profiles', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveText('Profile saved to CoreBAR.');
  expect(bridge.writes).toEqual([{ path: '/api/workspace/save-profile', method: 'POST', body: { revision: initialRevision, profileId: 2, scope: 'library', deviceRevision: observedProfiles.deviceRevision, authorityConfirmed: true } }]);
});

test('keeps profile saves available after a failed deployment that was already recovered', async ({ page }) => {
  await mockBridge(page, { workspace: { phase: 'ready', lastResult: 'The device profile list was not written.', lastFailure: { deployment: { reason: 'Fixture write interrupted.' } } } });
  await page.goto('/profiles');
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Restore last saved configuration' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
});

test('renames a profile in the draft using the reviewed revision', async ({ page }) => {
  const bridge = await mockBridge(page);
  await page.goto('/profiles');

  await page.getByRole('button', { name: 'Rename profile Studio' }).click();
  const dialog = page.getByRole('dialog', { name: 'Rename profile Studio' });
  await dialog.getByRole('textbox', { name: 'Profile name' }).fill('Studio afternoon');
  await dialog.getByRole('button', { name: 'Save name' }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Edit profile Studio afternoon', exact: true })).toBeVisible();
  await expect(page.getByText('Profile draft updated.')).toBeVisible();
  await expect(page.getByText('Unsynced changes')).toBeVisible();
  expect(bridge.writes).toEqual([{
    path: '/api/workspace/rename',
    method: 'POST',
    body: { id: 1, name: 'Studio afternoon', revision: initialRevision },
  }]);
  expect(bridge.unexpected).toEqual([]);
});

test('keeps the rename form open after a revision conflict and sends the write once', async ({ page }) => {
  const bridge = await mockBridge(page, { renameConflict: true });
  await page.goto('/profiles');

  await page.getByRole('button', { name: 'Rename profile Studio' }).click();
  const dialog = page.getByRole('dialog', { name: 'Rename profile Studio' });
  const input = dialog.getByRole('textbox', { name: 'Profile name' });
  await input.fill('Conflicting rename');
  await dialog.getByRole('button', { name: 'Save name' }).click();

  await expect(dialog.getByRole('alert')).toHaveText(staleRevisionMessage);
  await expect(input).toHaveValue('Conflicting rename');
  await expect(page.getByText('Profile draft updated.')).toBeHidden();
  expect(bridge.writes).toEqual([{
    path: '/api/workspace/rename',
    method: 'POST',
    body: { id: 1, name: 'Conflicting rename', revision: initialRevision },
  }]);
  expect(bridge.unexpected).toEqual([]);
});

test('offers direct local Save without Review or a baseline checklist', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: { authorityConfirmed: false, dirty: true } });
  await page.goto('/profiles');
  await expect(page.getByRole('button', { name: 'Review', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save and apply', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Draft saved locally. CoreBAR is unchanged.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(bridge.writes).toEqual([{ path: '/api/workspace/save-draft', method: 'POST', body: { revision: initialRevision, profileId: 1 } }]);
});


test('applies through the reviewed action and reports unverified recovery', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: { dirty: true }, unverifiedDeployment: true });
  await page.goto('/');

  await page.getByRole('button', { name: 'Sync to device' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sync profile library to CoreBAR' });
  const apply = dialog.getByRole('button', { name: 'Sync all and apply' });
  await expect(apply).toBeEnabled();
  expect(bridge.writes).toEqual([]);

  await apply.click();
  await expect(dialog.getByText(deploymentFailure)).toBeVisible();
  await expect(dialog.getByText('Deployment finished.', { exact: false })).toBeHidden();
  await expect(apply).toBeDisabled();
  expect(bridge.writes).toEqual([{
    path: '/api/workspace/deploy',
    method: 'POST',
    body: { revision: initialRevision, authorityConfirmed: true, scope: 'library', deviceRevision: 'fixture-device-profiles', profileId: 1 },
  }]);
  expect(bridge.unexpected).toEqual([]);
});

test('keeps Configure and Profiles within the mobile viewport', async ({ page }) => {
  const bridge = await mockBridge(page);
  await page.setViewportSize({ width: 375, height: 812 });

  for (const [path, heading, screenshot] of [
    ['/', 'CoreBAR layout', 'configure'],
    ['/profiles', 'Profiles', 'profiles'],
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    const dimensions = await page.evaluate(() => ({
      content: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
    }));
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
    const profileWidth = await page.getByRole('button', { name: 'Edit profile Studio', exact: true }).evaluate((element) => element.getBoundingClientRect().width);
    expect(profileWidth).toBeGreaterThan(120);

    if (path === '/profiles') await expect(page.getByText('Sample configuration')).toHaveCount(0);
    await capture(page, `${screenshot}-mobile`);
  }

  expect(bridge.writes).toEqual([]);
  expect(bridge.unexpected).toEqual([]);
});


test('returns keyboard focus after closing Options', async ({ page }) => {
  await mockBridge(page);
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Options' });
  await expect(trigger).toBeEnabled();
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Profile options' });
  await expect(dialog).toBeVisible();
  for (let index = 0; index < 5; index++) {
    await page.keyboard.press('Tab');
    await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});


test('restores an uncertain deployment from the inline recovery action', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: { phase: 'recovery-required', lastResult: deploymentFailure, dirty: true } });
  await page.goto('/');
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(deploymentFailure);
  await page.getByRole('button', { name: 'Restore last saved configuration' }).click();
  await expect(page.getByText('Last applied configuration restored.')).toBeVisible();
  expect(bridge.writes).toEqual([{ path: '/api/workspace/restore', method: 'POST', body: { revision: initialRevision, authorityConfirmed: true } }]);
});

test('saves profile presentation to the draft without switching the device', async ({ page }) => {
  const bridge = await mockBridge(page);
  await page.goto('/profiles');
  await page.getByRole('button', { name: 'Options', exact: true }).click();
  const card = page.getByRole('dialog', { name: 'Profile options' });
  await expect(card.getByRole('textbox', { name: 'Profile name' })).toHaveCount(0);
  await card.getByRole('checkbox', { name: 'Show profile name', exact: true }).check();
  await card.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card).toBeHidden();
  await expect(page.getByRole('button', { name: 'Options', exact: true })).toBeFocused();
  await expect(page.getByText('Unsynced changes')).toBeVisible();
  expect(bridge.writes).toEqual([{ path: '/api/workspace/profile-presentation', method: 'POST', body: { revision: initialRevision, id: 1, showName: true } }]);
});

test('Save directly checkpoints the editing profile locally without contacting CoreBAR', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: { dirty: true } });
  await page.goto('/?profile=2');
  await expect(page.getByRole('button', { name: 'Show on CoreBAR', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Draft saved locally. CoreBAR is unchanged.')).toBeVisible();
  expect(bridge.writes).toEqual([{ path: '/api/workspace/save-draft', method: 'POST', body: { revision: initialRevision, profileId: 2 } }]);
  expect(bridge.unexpected).toEqual([]);
});

test('Sync to device applies the selected unchanged profile without changing the default', async ({ page }) => {
  const bridge = await mockBridge(page);
  await page.goto('/?profile=2');
  await page.getByRole('button', { name: 'Sync to device', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Sync profile library to CoreBAR' });
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Sync all profiles', exact: true })).toBeEnabled();
  await expect(dialog.getByText(/also selects “Workshop” on the device/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Sync all and apply', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveText('Configuration applied.');
  expect(bridge.writes).toEqual([{ path: '/api/workspace/deploy', method: 'POST', body: { revision: initialRevision, authorityConfirmed: true, scope: 'library', deviceRevision: 'fixture-device-profiles', profileId: 2 } }]);
  expect(bridge.unexpected).toEqual([]);
});

test('saves profile deletions and default changes locally', async ({ page }) => {
  const studio = { id: 1, name: 'Studio', preferred: true, showName: false, hasIcon: false, widgets: [] };
  const workshop = { ...studio, id: 2, name: 'Workshop', preferred: false };
  const archive = { ...workshop, id: 3, name: 'Retired profile' };
  const appliedProject = { format: 'umpf-sqlite' as const, moduleCount: 0, profiles: [studio, workshop, archive] };
  const project = { ...appliedProject, profiles: [{ ...studio, preferred: false }, { ...workshop, preferred: true, showName: true }] };
  const bridge = await mockBridge(page, { workspace: { project, appliedProject } });
  await page.goto('/profiles?profile=1');
  await expect(page.getByText('Updated profile settings')).toHaveCount(0);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Draft saved locally. CoreBAR is unchanged.')).toBeVisible();
  expect(bridge.writes).toEqual([{ path: '/api/workspace/save-draft', method: 'POST', body: { revision: initialRevision, profileId: 1 } }]);
});

test('saves local default changes without requiring a device sync', async ({ page }) => {
  const studio = { id: 1, name: 'Studio', preferred: true, showName: false, hasIcon: false, widgets: [] };
  const appliedProject = { format: 'umpf-sqlite' as const, moduleCount: 0, profiles: [studio] };
  const project = { ...appliedProject, profiles: [{ ...studio, preferred: false }, { ...studio, id: 2, name: 'New Workshop' }] };
  const bridge = await mockBridge(page, { workspace: { project, appliedProject } });
  await page.goto('/profiles?profile=1');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Edit profile New Workshop', exact: true }).click();
  await expect(page).toHaveURL(/profile=2/);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Draft saved locally. CoreBAR is unchanged.')).toBeVisible();
  expect(bridge.writes).toEqual([{ path: '/api/workspace/save-draft', method: 'POST', body: { revision: initialRevision, profileId: 2 } }]);
});


test('allows saving a local deletion without removing the active device profile', async ({ page }) => {
  const studio = { id: 1, name: 'Studio', preferred: true, showName: false, hasIcon: false, widgets: [] };
  const workshop = { ...studio, id: 2, name: 'Workshop', preferred: false };
  const project = { format: 'umpf-sqlite' as const, moduleCount: 0, profiles: [studio] };
  const appliedProject = { ...project, profiles: [studio, workshop] };
  const bridge = await mockBridge(page, { workspace: { project, appliedProject, appliedProfileId: 2 } });
  await page.goto('/profiles');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Save and apply', exact: true })).toHaveCount(0);
  expect(bridge.writes).toEqual([]);
});

test('blocks Save during recovery', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: { phase: 'recovery-required', dirty: true, automation: { phase: 'recovery-required', dirty: true, authorityConfirmed: true } } });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Save and apply' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Restore last saved configuration' })).toBeEnabled();
  expect(bridge.writes).toEqual([]);
});

test('keeps device automation conflicts out of local Save', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: { automation: { phase: 'ready', dirty: true, authorityConfirmed: true }, profileAutomationConflicts: [
    { profileId: 1, ruleId: 4, name: 'Studio event', reason: 'Its module is excluded from Studio.' },
    { profileId: 2, ruleId: 5, name: 'Workshop event', reason: 'Its module is excluded from Workshop.' },
  ] } });
  await page.goto('/profiles?profile=2');
  await expect(page.getByText('Workshop event', { exact: false })).toHaveCount(0);
  await expect(page.getByText('Studio event', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Open Automations' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save and apply', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
  expect(bridge.writes).toEqual([]);
});

test('opens the widget library from an empty screen slot without changing hardware', async ({ page }) => {
  const bridge = await mockBridge(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Add widget · Empty slot 3', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Add a native widget' })).toBeVisible();
  expect(bridge.writes).toEqual([]);
  expect(bridge.unexpected).toEqual([]);
});

test('reorders the visual screen by dragging a widget and keeps the change local', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: {
    project: { format: 'umpf-sqlite', moduleCount: 0, profiles: [{
      id: 1, name: 'Studio', preferred: true, showName: false, hasIcon: false,
      widgets: [
        { id: 11, name: 'Studio clock', kind: 'clock', nativeType: 'TIME', order: 0, removable: true, editableName: true },
        { id: 12, name: 'Studio timer', kind: 'timer', nativeType: 'TIMER', order: 1, removable: true, editableName: true },
      ],
    }] },
    layout: [{ profileId: 1, usedSlots: 3, capacity: 5, unknownSize: false, canAdd: true }],
  } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Studio clock', exact: true }).dragTo(page.getByRole('button', { name: 'Studio timer', exact: true }));
  await expect(page.getByText('Unsynced changes', { exact: true })).toBeVisible();
  expect(bridge.writes).toEqual([{ path: '/api/workspace/reorder', method: 'POST', body: { revision: initialRevision, profileId: 1, ids: [12, 11] } }]);
  expect(bridge.unexpected).toEqual([]);
});

test('opens focused widget settings from the mobile canvas and restores focus on close', async ({ page }) => {
  const bridge = await mockBridge(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const tile = page.getByRole('button', { name: 'Studio clock', exact: true });
  await tile.click();
  const dialog = page.getByRole('dialog', { name: 'Studio clock', exact: true });
  await expect(dialog.getByRole('textbox', { name: 'Display name' })).toHaveValue('Studio clock');
  const bounds = await dialog.boundingBox();
  expect(bounds?.x).toBeGreaterThanOrEqual(0);
  expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(375);
  await page.addStyleTag({ content: 'nextjs-portal { visibility: hidden; }' });
  await page.screenshot({ path: fileURLToPath(new URL('../artifacts/redesign-qa/widget-inspector-mobile.png', import.meta.url)), animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Close widget settings' }).click();
  await expect(dialog).toBeHidden();
  await expect(tile).toBeFocused();
  expect(bridge.writes).toEqual([]);
  expect(bridge.unexpected).toEqual([]);
});

test('places profile deletion beside Rename and requires confirmation before changing the draft', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: { profileDeletion: [
    { id: 1, allowed: false, reason: 'The default profile cannot be deleted.' },
    { id: 2, allowed: true, reason: null },
  ] } });
  await page.goto('/profiles');
  let workspace = await page.evaluate(async () => (await fetch('/api/workspace')).json());
  const writes: unknown[] = [];
  await page.route('**/api/workspace', (route) => route.fulfill({ json: workspace }));
  await page.route('**/api/workspace/delete-profile', (route) => {
    writes.push(route.request().postDataJSON());
    workspace = { ...workspace, revision: 'deleted-profile-revision', dirty: true,
      project: { ...workspace.project, profiles: workspace.project.profiles.filter((profile: { id: number }) => profile.id !== 2) },
    };
    return route.fulfill({ json: workspace });
  });
  await expect(page.getByRole('button', { name: 'Delete profile Studio' })).toBeDisabled();
  await page.getByRole('button', { name: 'Edit profile Workshop', exact: true }).click();
  const rename = page.getByRole('button', { name: 'Rename profile Workshop' });
  const remove = page.getByRole('button', { name: 'Delete profile Workshop', exact: true });
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(remove).toBeVisible();
    const renameBox = await rename.boundingBox();
    const removeBox = await remove.boundingBox();
    expect(Math.abs(renameBox!.y - removeBox!.y)).toBeLessThan(1);
  }
  await remove.click();
  const dialog = page.getByRole('dialog', { name: 'Delete profile Workshop' });
  const confirm = dialog.getByRole('button', { name: 'Delete', exact: true });
  await expect(confirm).toBeDisabled();
  expect(writes).toEqual([]);
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await remove.click();
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('checkbox').check();
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Workshop', exact: true })).toBeHidden();
  expect(writes).toEqual([{ revision: initialRevision, id: 2 }]);
  expect(bridge.writes).toEqual([]);
});

test('keeps Options separate from Rename and preserves input after a stale-revision error', async ({ page }) => {
  const bridge = await mockBridge(page);
  await page.goto('/profiles');
  const trigger = page.getByRole('button', { name: 'Options', exact: true });
  const rename = page.getByRole('button', { name: 'Rename profile Studio', exact: true });
  const [optionsBox, renameBox] = await Promise.all([trigger.boundingBox(), rename.boundingBox()]);
  expect(Math.abs(optionsBox!.y - renameBox!.y)).toBeLessThan(1);
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Profile options', exact: true });
  const showName = dialog.getByRole('checkbox', { name: 'Show profile name', exact: true });
  await expect(dialog.getByRole('textbox', { name: 'Profile name' })).toHaveCount(0);
  await showName.check();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(trigger).toBeFocused();
  expect(bridge.writes).toEqual([]);
  await trigger.click();
  await expect(showName).not.toBeChecked();
  await showName.check();
  const state = await page.evaluate(async () => (await fetch('/api/workspace')).json());
  const writes: unknown[] = [];
  await page.route('**/api/workspace/profile-presentation', (route) => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ status: 409, json: { error: staleRevisionMessage } });
  });
  await page.route('**/api/workspace', (route) => route.fulfill({ json: { ...state, revision: 'external-edit' } }));
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText(staleRevisionMessage);
  await expect(showName).toBeChecked();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => writes.length).toBe(2);
  expect(writes).toEqual(Array(2).fill({ revision: initialRevision, id: 1, showName: true }));
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await trigger.click();
  await expect(showName).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => writes.length).toBe(3);
  expect(writes[2]).toEqual({ revision: 'external-edit', id: 1, showName: false });
});
