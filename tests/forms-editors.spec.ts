import { expect, test } from '@playwright/test';
import { initialRevision, mockBridge } from './bridge-fixture';

test('clears the TrueNAS API key after a rejected credential write', async ({ page }) => {
  await mockBridge(page);
  const writes: unknown[] = [];
  await page.route('**/api/connections', (route) => route.fulfill({ json: {
    truenas: { url: 'https://fixture.example', name: 'TrueNAS', sensor: '', hasCredential: true },
  } }));
  await page.route('**/api/connections/truenas', (route) => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ status: 400, json: { error: 'Fixture credential rejected.' } });
  });

  await page.goto('/providers/truenas');
  const key = page.getByLabel('TrueNAS API key');
  await page.getByLabel('Display name').fill('Fixture server');
  await key.fill('rejected-fixture-key');
  await page.getByRole('button', { name: 'Save connection' }).click();
  await expect(page.getByText('Fixture credential rejected.')).toBeVisible();
  await expect(key).toHaveValue('');
  await expect(page.getByLabel('Display name')).toHaveValue('Fixture server');
  expect(writes).toEqual([{ url: 'https://fixture.example', name: 'Fixture server', sensor: '', key: 'rejected-fixture-key' }]);
});

test('saves the host widget name, icon size and action together across tabs', async ({ page }) => {
  const widget = { id: 11, name: 'Open file', kind: 'host', nativeType: 'PC_CONTROL', order: 0, removable: true, editableName: true };
  const project = {
    format: 'umpf-sqlite' as const, moduleCount: 0,
    profiles: [{ id: 1, name: 'Studio', preferred: true, showName: false, hasIcon: false, widgets: [widget] }],
  };
  const payload = { action: 'openFile', params: { path: '/tmp/fixture.txt' } };
  await mockBridge(page, { workspace: {
    project, appliedProject: project,
    hostWidgets: {
      catalog: [{ action: 'openFile', label: 'Open a file', fields: [{ key: 'path', label: 'File path' }] }],
      widgets: [{ id: widget.id, name: widget.name, editable: true, iconScale: 60, payload }],
    },
  } });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.getByRole('button', { name: widget.name, exact: true }).click();
  const workspace = await page.evaluate(async () => (await fetch('/api/workspace')).json());
  const writes: unknown[] = [];
  await page.route('**/api/workspace/configure-host-widget', (route) => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: workspace });
  });
  const inspector = page.getByRole('dialog', { name: widget.name });
  const update = inspector.getByRole('button', { name: 'Update draft', exact: true });
  await expect(update).toBeDisabled();
  await inspector.getByLabel('Display name').fill('Open notes');
  await inspector.getByRole('tab', { name: 'Appearance', exact: true }).click();
  const number = inspector.getByLabel('Icon size (%)');
  const slider = inspector.getByRole('slider', { name: 'Adjust icon size' });
  await expect(number).toHaveValue('60');
  await number.fill('71');
  await expect(slider).toHaveValue('71');
  await slider.press('ArrowRight');
  await expect(number).toHaveValue('72');
  await expect(inspector.locator('[style*="--widget-preview-scale"]')).toHaveCSS('--widget-preview-scale', '72%');
  await inspector.getByRole('tab', { name: 'Action', exact: true }).click();
  await inspector.getByLabel('File path').fill('/tmp/notes.txt');
  await expect(update).toHaveCount(1);
  expect(writes).toEqual([]);
  await update.click();
  await expect(inspector.getByText('Draft updated locally.')).toBeVisible();
  expect(writes).toEqual([{ revision: initialRevision, id: widget.id, name: 'Open notes', iconScale: 72, payload: { action: 'openFile', params: { path: '/tmp/notes.txt' } } }]);
});
