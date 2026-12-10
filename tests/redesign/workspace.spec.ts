import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { deploymentFailure, initialRevision, mockBridge, staleRevisionMessage } from './bridge-fixture';

async function capture(page: Page, name: string) {
  await page.addStyleTag({ content: 'nextjs-portal { visibility: hidden; }' });
  await page.screenshot({
    path: fileURLToPath(new URL(`../../artifacts/redesign-qa/${name}.png`, import.meta.url)),
    fullPage: true,
    animations: 'disabled',
  });
}

test('switches editor profiles through the URL without sending a device command', async ({ page }) => {
  const bridge = await mockBridge(page);

  await page.goto('/');
  const profile = page.getByRole('combobox', { name: 'Editing profile' });
  await expect(profile).toHaveValue('1');
  await expect(page.getByRole('button', { name: /Studio clock/ })).toBeVisible();
  await capture(page, 'configure-desktop');

  await profile.selectOption('2');
  await expect(page).toHaveURL(/\?profile=2$/);
  await expect(page.getByRole('button', { name: /Workshop timer/ })).toBeVisible();

  await page.getByRole('link', { name: 'Profiles', exact: true }).click();
  await expect(page).toHaveURL(/\/profiles\?profile=2$/);
  await expect(page.getByText('Sample configuration')).toBeVisible();
  await capture(page, 'profiles-desktop');
  await page.getByRole('link', { name: 'Edit profile Studio' }).click();
  await expect(page).toHaveURL(/\?profile=1$/);
  await expect(profile).toHaveValue('1');
  expect(bridge.writes).toEqual([]);
  expect(bridge.unexpected).toEqual([]);
});

test('renames a profile in the draft using the reviewed revision', async ({ page }) => {
  const bridge = await mockBridge(page);
  await page.goto('/profiles');

  await page.getByRole('button', { name: 'Rename profile Studio' }).click();
  const dialog = page.getByRole('dialog', { name: 'Rename profile Studio' });
  await dialog.getByRole('textbox', { name: 'Profile name' }).fill('Studio afternoon');
  await dialog.getByRole('button', { name: 'Save name' }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Studio afternoon' })).toBeVisible();
  await expect(page.getByText('Profile draft updated.')).toBeVisible();
  await expect(page.getByText('Changes not applied')).toBeVisible();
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

test('blocks deployment while the baseline awaits confirmation', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: { authorityConfirmed: false, dirty: true } });
  await page.goto('/');

  await page.getByRole('button', { name: 'Review' }).click();
  const dialog = page.getByRole('dialog', { name: 'Review configuration' });
  await expect(dialog.getByRole('heading', { name: 'Confirm imported baseline' })).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: 'The imported project is current and complete.' })).toBeEnabled();
  await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
  await expect(dialog.getByRole('button', { name: 'Save and apply' })).toBeDisabled();
  expect(bridge.writes).toEqual([]);
  expect(bridge.unexpected).toEqual([]);
});

test('applies through the reviewed action and reports unverified recovery', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: { dirty: true }, unverifiedDeployment: true });
  await page.goto('/');

  await page.getByRole('button', { name: 'Review' }).click();
  const dialog = page.getByRole('dialog', { name: 'Review configuration' });
  const apply = dialog.getByRole('button', { name: 'Save and apply' });
  await expect(apply).toBeEnabled();
  expect(bridge.writes).toEqual([]);

  await apply.click();
  await expect(dialog.getByText(deploymentFailure)).toBeVisible();
  await expect(dialog.getByText('Deployment finished.', { exact: false })).toBeHidden();
  await expect(apply).toBeDisabled();
  expect(bridge.writes).toEqual([{
    path: '/api/workspace/deploy',
    method: 'POST',
    body: { revision: initialRevision, authorityConfirmed: true, profileId: 1 },
  }]);
  expect(bridge.unexpected).toEqual([]);
});

test('keeps Configure and Profiles within the mobile viewport', async ({ page }) => {
  const bridge = await mockBridge(page);
  await page.setViewportSize({ width: 375, height: 812 });

  for (const [path, heading, screenshot] of [
    ['/', 'CoreBAR layout', 'configure'],
    ['/profiles', 'Profile library', 'profiles'],
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    const dimensions = await page.evaluate(() => ({
      content: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
    }));
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
    const profileWidth = await page.getByRole('combobox', { name: 'Editing profile' }).evaluate((element) => element.getBoundingClientRect().width);
    expect(profileWidth).toBeGreaterThan(180);

    if (path === '/profiles') await expect(page.getByText('Sample configuration')).toBeVisible();
    await capture(page, `${screenshot}-mobile`);
  }

  expect(bridge.writes).toEqual([]);
  expect(bridge.unexpected).toEqual([]);
});


test('returns keyboard focus after closing review', async ({ page }) => {
  await mockBridge(page);
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Review' });
  await expect(trigger).toBeEnabled();
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Review configuration' });
  await expect(dialog).toBeVisible();
  for (let index = 0; index < 5; index++) {
    await page.keyboard.press('Tab');
    await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});


test('confirms the imported baseline locally before enabling save and apply', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: { authorityConfirmed: false, dirty: true } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Review' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('checkbox', { name: 'The imported project is current and complete.' }).check();
  await dialog.getByRole('button', { name: 'Confirm imported baseline' }).click();
  await expect(dialog.getByRole('heading', { name: 'Confirm imported baseline' })).toBeHidden();
  await expect(dialog.getByRole('button', { name: 'Save and apply' })).toBeEnabled();
  expect(bridge.writes).toEqual([{ path: '/api/workspace/confirm-baseline', method: 'POST', body: { revision: initialRevision, baselineHash: 'fixture-baseline-hash', authorityConfirmed: true } }]);
});

test('recovers an uncertain deployment only with a separate restore confirmation', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: { phase: 'recovery-required', lastResult: deploymentFailure, dirty: true } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Review' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Restore last applied configuration' })).toBeDisabled();
  await dialog.getByRole('checkbox', { name: 'Send the last applied snapshot to CoreBAR.' }).check();
  await dialog.getByRole('button', { name: 'Restore last applied configuration' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Last applied configuration restored.');
  expect(bridge.writes).toEqual([{ path: '/api/workspace/restore', method: 'POST', body: { revision: initialRevision, authorityConfirmed: true } }]);
});

test('saves profile presentation to the draft without switching the device', async ({ page }) => {
  const bridge = await mockBridge(page);
  await page.goto('/profiles');
  const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Studio', exact: true }) });
  await card.getByText('Profile options').click();
  await card.getByRole('checkbox', { name: 'Show profile name', exact: true }).check();
  await card.getByRole('button', { name: 'Update presentation draft' }).click();
  await expect(page.getByText('Changes not applied')).toBeVisible();
  expect(bridge.writes).toEqual([{ path: '/api/workspace/profile-presentation', method: 'POST', body: { revision: initialRevision, id: 1, showName: true } }]);
});

test('Review saves locally without issuing a device command', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: { dirty: true } });
  await page.goto('/?profile=2');
  await expect(page.getByRole('button', { name: 'Show on CoreBAR', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Review configuration' });
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveText('Profile saved locally. CoreBAR has not changed.');
  expect(bridge.writes).toEqual([{ path: '/api/workspace/save-profile', method: 'POST', body: { revision: initialRevision } }]);
  expect(bridge.unexpected).toEqual([]);
});

test('Save and apply opens the selected unchanged profile without changing the default', async ({ page }) => {
  const bridge = await mockBridge(page);
  await page.goto('/?profile=2');
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Review configuration' });
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
  await expect(dialog.getByText('Save and apply sends the configuration and opens “Workshop” on CoreBAR. The default profile stays unchanged.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Save and apply', exact: true }).click();
  await expect(dialog.getByRole('status')).toHaveText('Configuration applied.');
  expect(bridge.writes).toEqual([{ path: '/api/workspace/deploy', method: 'POST', body: { revision: initialRevision, authorityConfirmed: true, profileId: 2 } }]);
  expect(bridge.unexpected).toEqual([]);
});

test('review blocks save and apply during recovery', async ({ page }) => {
  const bridge = await mockBridge(page, { workspace: { phase: 'recovery-required', dirty: true } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Review configuration' });
  await expect(dialog.getByRole('button', { name: 'Save and apply' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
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
  await expect(page.getByText('Changes not applied', { exact: true })).toBeVisible();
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
  await page.screenshot({ path: fileURLToPath(new URL('../../artifacts/redesign-qa/widget-inspector-mobile.png', import.meta.url)), animations: 'disabled' });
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
  const rename = page.getByRole('button', { name: 'Rename profile Workshop' });
  const remove = page.getByRole('button', { name: 'Delete profile Workshop', exact: true });
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(remove).toBeVisible();
    const renameBox = await rename.boundingBox();
    const removeBox = await remove.boundingBox();
    expect(Math.abs(renameBox!.y - removeBox!.y)).toBeLessThan(1);
  }
  await expect(page.getByRole('button', { name: 'Delete profile Studio' })).toBeDisabled();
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
