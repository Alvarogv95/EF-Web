const dotenv = require('dotenv');
const { defineConfig, devices } = require('@playwright/test');

const env = process.env.ENV || 'qa';

// En CI usamos vars/secrets (BASE_URL) y no dependemos de .env.*
if (!process.env.CI) {
  dotenv.config({ path: `.env.${env}` });
}

if (!process.env.BASE_URL) {
  throw new Error(
    `BASE_URL is not set. In CI set it via GitHub Variables/Secrets. Locally set it in .env.${env} or env var BASE_URL.`
  );
}

if (process.env.CI) {
  console.log('ENV:', process.env.ENV);
  console.log('BASE_URL:', process.env.BASE_URL);
  console.log(`\nRunning environment: ${env}`);
  console.log(`Base URL: ${process.env.BASE_URL}\n`);
}

module.exports = defineConfig({
  testDir: './tests',
  outputDir: 'test-results',

  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,

  // Opcional: más margen en CI
  timeout: process.env.CI ? 60000 : 30000,

  reporter: [
    ['html', { open: 'never', port: 0 }],
    ['list'],
    ['junit', { outputFile: 'test-results/junit.xml' }],
  ],

  use: {
    baseURL: process.env.BASE_URL,
    testIdAttribute: 'test-id',
    navigationTimeout: 60000,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    headless: process.env.CI ? true : process.env.HEADLESS !== 'false',
  },

  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
