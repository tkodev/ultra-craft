import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { mockBridge, initialRevision } from './bridge-fixture';

test('downloads binary configuration and requires a reviewed import before local activation', async ({ page }) => {
  const base = await mockBridge(page);
  const bytes = Buffer.from('SQLite format 3\0fixture binary bytes');
  const configuration = { configured: true, revision: 'selection-v1', workspaceRevision: initialRevision, active: 'sample-config', records: [{ id: 'sample-config', label: 'Sample configuration' }], dirty: false };
  const writes: unknown[] = [];
  let upload: Buffer | null = null;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/workspace/export') return route.fulfill({ contentType: 'application/octet-stream', body: bytes });
    if (path === '/api/configuration/preview') {
      upload = route.request().postDataBuffer();
      expect(route.request().headers()['content-type']).toBe('application/octet-stream');
      return route.fulfill({ json: { ...configuration, token: 'fixture-import-token', profiles: [{ name: 'Imported profile', widgets: 2 }], moduleCount: 1, attachmentCount: 3, association: 'matched' } });
    }
    if (path === '/api/configuration/activate') { writes.push(route.request().postDataJSON()); return route.fulfill({ json: configuration }); }
    return route.fallback();
  });
  await page.goto('/profiles');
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
  expect(base.writes).toEqual([]);
});
