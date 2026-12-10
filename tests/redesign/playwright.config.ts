import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export default defineConfig({
  testDir: '.',
  outputDir: fileURLToPath(new URL('../../artifacts/redesign-qa/playwright/', import.meta.url)),
  reporter: 'list',
  use: {
    baseURL: process.env.REDESIGN_BASE_URL ?? 'http://127.0.0.1:16140',
    browserName: 'chromium',
    launchOptions: existsSync(chrome) ? { executablePath: chrome } : {},
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
});
