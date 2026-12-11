import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { mockBridge, initialRevision } from './bridge-fixture';

test('downloads binary configuration and requires a reviewed import before local activation', async ({ page }) => {
  const base = await mockBridge(page);
  const bytes = Buffer.from('SQLite format 3\0fixture binary bytes');
  let configuration = { configured: true, revision: 'selection-v1', workspaceRevision: initialRevision, active: 'sample-config', records: [{ id: 'sample-config', label: 'Sample configuration' }], dirty: false };
  const writes: unknown[] = [];
  let upload: Buffer | null = null;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/configuration') return route.fulfill({ json: configuration });
    if (path === '/api/workspace/export') return route.fulfill({ contentType: 'application/octet-stream', body: bytes });
    if (path === '/api/configuration/preview') {
      upload = route.request().postDataBuffer();
      expect(route.request().headers()['content-type']).toBe('application/octet-stream');
      return route.fulfill({ json: { ...configuration, token: 'fixture-import-token', profiles: [{ name: 'Imported profile', widgets: 2 }], moduleCount: 1, attachmentCount: 3, association: 'matched' } });
    }
    if (path === '/api/configuration/activate') {
      const input = route.request().postDataJSON();
      writes.push(input);
      configuration = input.token ? {
        ...configuration,
        revision: 'selection-v2',
        workspaceRevision: 'imported-workspace-revision',
        active: 'imported-config',
        records: [...configuration.records, { id: 'imported-config', label: input.name }],
      } : { ...configuration, active: input.id };
      return route.fulfill({ json: configuration });
    }
    return route.fallback();
  });
  await page.goto('/profiles');
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Import configuration', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Export configuration', exact: true })).toHaveCount(0);

  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Workspace configuration' })).toBeVisible();
  await page.getByRole('button', { name: 'Export configuration', exact: true }).click();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download .umpf' }).click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toBe('Ultra-Craft.umpf');
  expect(await readFile((await download.path())!)).toEqual(bytes);
  await page.getByRole('button', { name: 'Import configuration', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Configuration file').setInputFiles({ name: 'Roundtrip.umpf', mimeType: 'application/octet-stream', buffer: bytes });
  await dialog.getByRole('button', { name: 'Review file' }).click();
  await expect(dialog.getByText('Imported profile · 2 widgets')).toBeVisible();
  expect(upload).toEqual(bytes);
  expect(writes).toEqual([]);
  await dialog.getByRole('button', { name: 'Import to workspace' }).click();
  await expect(page.getByText('Configuration selected locally.')).toBeVisible();
  expect(writes).toEqual([{ token: 'fixture-import-token', name: 'Roundtrip', revision: 'selection-v1', workspaceRevision: initialRevision, confirm: true }]);

  const headers = page.getByRole('region', { name: 'Workspace configuration' }).locator('header');
  await expect(headers).toHaveCount(3);
  await expect(headers.first()).toHaveCSS('border-bottom-width', '1px');
  for (const header of await headers.all()) await expect(header).toHaveCSS('border-top-width', '0px');

  await page.getByRole('button', { name: 'Open Sample configuration' }).click();
  await expect(dialog.getByRole('heading', { name: 'Open Sample configuration' })).toBeVisible();
  expect(writes).toHaveLength(1);
  await dialog.getByRole('button', { name: 'Open configuration' }).click();
  await expect(page.getByRole('button', { name: 'Open Roundtrip' })).toBeVisible();
  expect(writes[1]).toEqual({ id: 'sample-config', revision: 'selection-v2', workspaceRevision: 'imported-workspace-revision', confirm: true });
  await expect(page).toHaveURL('/settings');
  expect(base.writes).toEqual([]);
});

test('opens configuration settings from Profiles when no configuration is loaded', async ({ page }) => {
  await mockBridge(page);
  await page.route('**/api/workspace', (route) => route.fulfill({ json: { configured: false } }));
  await page.route('**/api/configuration', (route) => route.fulfill({ json: {
    configured: false, revision: 'empty-selection', workspaceRevision: null, active: null, records: [], dirty: false,
  } }));

  await page.goto('/profiles');
  await page.getByRole('link', { name: 'Open configuration settings' }).click();
  await expect(page).toHaveURL('/settings#workspace-configuration');
  await expect(page.getByRole('button', { name: 'Import configuration', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Export configuration', exact: true })).toBeDisabled();
});

test('renames the workspace locally with validation, cancel and stale-revision protection', async ({ page }) => {
  const bridge = await mockBridge(page);
  let configuration = { configured: true, revision: 'selection-v1', workspaceRevision: initialRevision, active: 'sample-config', records: [{ id: 'sample-config', label: 'Sample configuration' }], dirty: false };
  const writes: unknown[] = [];
  let conflict = false;
  await page.route('**/api/configuration', route => route.fulfill({ json: configuration }));
  await page.route('**/api/configuration/rename', route => {
    const input = route.request().postDataJSON();
    writes.push(input);
    if (conflict) {
      configuration = { ...configuration, revision: 'selection-external' };
      return route.fulfill({ status: 400, json: { error: 'Workspace changed. Close and reopen Rename workspace.' } });
    }
    configuration = { ...configuration, revision: 'selection-v2', records: [{ id: 'sample-config', label: input.name }] };
    return route.fulfill({ json: configuration });
  });
  await page.goto('/settings');
  const trigger = page.getByRole('button', { name: 'Rename workspace', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Rename workspace', exact: true });
  const name = dialog.getByRole('textbox', { name: 'Workspace name', exact: true });
  await expect(name).toHaveValue('Sample configuration');
  await name.fill(' ');
  await dialog.getByRole('button', { name: 'Save name' }).click();
  await expect(dialog.getByText('Enter a name.')).toBeVisible();
  expect(writes).toEqual([]);
  await name.fill('Cancelled name');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(name).toHaveValue('Sample configuration');
  await name.fill('  My desk  ');
  await dialog.getByRole('button', { name: 'Save name' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('My desk', { exact: true })).toBeVisible();
  await expect(trigger).toBeFocused();
  expect(writes).toEqual([{ id: 'sample-config', revision: 'selection-v1', name: 'My desk' }]);
  conflict = true;
  await trigger.click();
  await name.fill('Keep my input');
  await dialog.getByRole('button', { name: 'Save name' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Workspace changed. Close and reopen Rename workspace.');
  await expect(name).toHaveValue('Keep my input');
  await dialog.getByRole('button', { name: 'Save name' }).click();
  await expect.poll(() => writes.length).toBe(3);
  expect(writes.slice(1)).toEqual(Array(2).fill({ id: 'sample-config', revision: 'selection-v2', name: 'Keep my input' }));
  expect(bridge.writes).toEqual([]);
});
