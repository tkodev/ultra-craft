import { test, expect } from '@playwright/test';
import { mockBridge } from './bridge-fixture';

test('validates owner setup fields before requesting account creation', async ({ page }) => {
  await mockBridge(page);
  const writes: string[] = [];
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/runtime') return route.fulfill({ json: { mode: 'local', authRequired: true, setupRequired: true } });
    if (route.request().method() === 'POST') writes.push(path);
    return route.fallback();
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Create owner account' }).click();
  await expect(page.getByLabel('Email address')).toBeFocused();
  await expect(page.getByText('Enter your email address.', { exact: true })).toBeVisible();
  await page.getByLabel('Email address').fill('not-an-email');
  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByRole('button', { name: 'Create owner account' }).click();
  await expect(page.getByText('Enter a valid email address.', { exact: true })).toBeVisible();
  await expect(page.getByText('Use 12–128 characters.', { exact: true })).toBeVisible();
  expect(writes).toEqual([]);
});

test('rejects blank profile names and resets a cancelled rename draft', async ({ page }) => {
  const bridge = await mockBridge(page);
  await page.goto('/profiles');
  await page.getByRole('button', { name: 'Rename profile Studio' }).click();
  const dialog = page.getByRole('dialog');
  const name = dialog.getByRole('textbox', { name: 'Profile name' });
  await name.fill('   ');
  await dialog.getByRole('button', { name: 'Save name' }).click();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toBeFocused();
  expect(bridge.writes).toEqual([]);
  await name.fill('Discard this name');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Rename profile Studio' }).click();
  await expect(name).toHaveValue('Studio');
  await expect(name).not.toHaveAttribute('aria-invalid', 'true');
});

test('validates device addresses locally and discards cancelled edits', async ({ page }) => {
  const bridge = await mockBridge(page);
  await page.goto('/devices');
  await page.getByRole('button', { name: 'Edit address', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit address' });
  const address = dialog.getByRole('textbox', { name: 'IPv4 address' });
  const original = await address.inputValue();
  await address.fill('999.168.1.1');
  await dialog.getByRole('button', { name: 'Save address' }).click();
  await expect(address).toHaveAttribute('aria-invalid', 'true');
  await expect(address).toBeFocused();
  expect(bridge.writes).toEqual([]);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Check connection', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Edit address', exact: true }).click();
  await expect(address).toHaveValue(original);
  await expect(address).not.toHaveAttribute('aria-invalid', 'true');
});
