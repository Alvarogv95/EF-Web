import dotenv from 'dotenv';
import { defineConfig, devices } from '@playwright/test';
const env = process.env.ENV || 'qa';
dotenv.config({
  path: `.env.${env}`});
  if (!process.env.BASE_URL) {
  throw new Error(`BASE_URL is not set. Provide it via .env.${env} or env var BASE_URL.`);
}

if (process.env.CI) {
  console.log('ENV:', process.env.ENV);
  console.log('BASE_URL:', process.env.BASE_URL);
  console.log(`\nRunning environment: ${env}`);
  console.log(`Base URL: ${process.env.BASE_URL}\n`);
}

export default defineConfig({
  testDir: './tests',
  outputDir: 'test-results',

  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,

 reporter: [
  ['html', { open: 'never', port: 0 }],
  ['list'],
  ['junit', { outputFile: 'test-results/junit.xml' }],
],

  use: {

    baseURL: process.env.BASE_URL,
    navigationTimeout: 60000,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    headless: true,
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },

    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },

    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },

  ],
});

