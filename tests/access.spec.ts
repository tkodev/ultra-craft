import { test, expect } from '@playwright/test';
import { mockBridge } from './bridge-fixture';

for (const mode of ['local', 'docker']) test(`${mode} web login gates workspace queries and sign-out removes the protected shell`, async ({ page }) => {
  await mockBridge(page);
  let signedIn = false;
  let workspaceReads = 0;
  let signIns = 0;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/runtime') return route.fulfill({ json: { mode, authRequired: true, capabilities: { macHostActions: false } } });
    if (path === '/api/auth/get-session') return route.fulfill({ json: signedIn ? { user: { email: 'owner@example.test', name: 'Owner' } } : null });
    if (path === '/api/auth/sign-in/email') {
      signIns++;
      if (route.request().postDataJSON().password !== 'fixture-only-password') return route.fulfill({ status: 401, json: { error: 'Invalid credentials' } });
      signedIn = true;
      return route.fulfill({ json: { user: { email: 'owner@example.test' } } });
    }
    if (path === '/api/auth/sign-out') { signedIn = false; return route.fulfill({ json: { success: true } }); }
    if (path === '/api/workspace') workspaceReads++;
    return route.fallback();
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  expect(workspaceReads).toBe(0);
  await page.getByLabel('Email address').fill('owner@example.test');
  await page.getByLabel('Password', { exact: true }).fill('incorrect-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Sign-in failed.' })).toBeVisible();
  expect(workspaceReads).toBe(0);
  expect(signIns).toBe(1);
  await page.getByLabel('Password', { exact: true }).fill('fixture-only-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'CoreBAR layout' })).toBeVisible();
  expect(workspaceReads).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'CoreBAR layout' })).toBeHidden();
});

test('first-run local setup creates an owner before sign-in without loading private data', async ({ page }) => {
  await mockBridge(page);
  let setupRequired = true;
  let protectedReads = 0;
  let setups = 0;
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/runtime') return route.fulfill({ json: { mode: 'local', authRequired: true, setupRequired, capabilities: { macHostActions: true } } });
    if (path === '/api/auth/get-session') return route.fulfill({ json: null });
    if (path === '/api/auth/setup') {
      setups++;
      expect(route.request().postDataJSON()).toEqual({ email: 'owner@example.test', password: 'fixture-only-password' });
      setupRequired = false;
      return route.fulfill({ json: { ok: true } });
    }
    protectedReads++;
    return route.fallback();
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Set up your owner account' })).toBeVisible();
  expect(protectedReads).toBe(0);
  await page.getByLabel('Email address').fill('owner@example.test');
  await page.getByLabel('Password', { exact: true }).fill('fixture-only-password');
  await page.getByRole('button', { name: 'Create owner account' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to Ultra Craft' })).toBeVisible();
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
  expect(setups).toBe(1);
  expect(protectedReads).toBe(0);
});
