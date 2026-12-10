import { expect, test } from '@playwright/test';
import { initialRevision, mockBridge } from './bridge-fixture';

test('clears provider secrets after changing authentication method or a rejected write', async ({ page }) => {
  await mockBridge(page);
  const writes: unknown[] = [];
  await page.route('**/api/connections', (route) => route.fulfill({ json: {
    truenas: { url: '', name: 'TrueNAS', sensor: '', hasCredential: false },
    beszel: { url: 'https://fixture.example', name: 'Beszel', sensor: '', hasCredential: true, systemId: '' },
  } }));
  await page.route('**/api/connections/beszel', (route) => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ status: 400, json: { error: 'Fixture credential rejected.' } });
  });

  await page.goto('/providers/beszel');
  const password = page.getByLabel('Password', { exact: true });
  const email = page.getByLabel('Account email');
  const method = page.getByLabel('Authentication method');
  const token = page.getByLabel('Beszel API token');
  const save = page.getByRole('button', { name: 'Save connection' });
  await password.fill('fixture-password');
  await save.click();
  await expect(page.getByText('Enter the account email for this password.')).toBeVisible();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  expect(writes).toEqual([]);

  await email.fill('fixture@example.test');
  await method.selectOption('token');
  await expect(token).toHaveValue('');
  await token.fill('discarded-fixture-token');
  await method.selectOption('account');
  await expect(password).toHaveValue('');
  await expect(email).toHaveValue('');

  await method.selectOption('token');
  await page.getByLabel('Display name').fill('Fixture server');
  await token.fill('rejected-fixture-token');
  await save.click();
  await expect(page.getByText('Fixture credential rejected.')).toBeVisible();
  await expect(token).toHaveValue('');
  await expect(page.getByLabel('Display name')).toHaveValue('Fixture server');
  expect(writes).toEqual([{ url: 'https://fixture.example', name: 'Fixture server', token: 'rejected-fixture-token' }]);
});

test('keeps the host widget scale preview and revisioned save payload in sync', async ({ page }) => {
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
  await inspector.getByRole('tab', { name: 'Appearance', exact: true }).click();
  const number = inspector.getByLabel('Icon size (%)');
  const slider = inspector.getByRole('slider', { name: 'Adjust icon size' });
  await expect(number).toHaveValue('60');
  await number.fill('71');
  await expect(slider).toHaveValue('71');
  await slider.press('ArrowRight');
  await expect(number).toHaveValue('72');
  await expect(inspector.locator('[style*="--widget-preview-scale"]')).toHaveCSS('--widget-preview-scale', '72%');
  await inspector.getByRole('button', { name: 'Update draft', exact: true }).click();
  await expect(inspector.getByText('Draft updated. Review to save or apply.')).toBeVisible();
  expect(writes).toEqual([{ revision: initialRevision, id: widget.id, name: widget.name, iconScale: 72, payload }]);
});
