const dotenv = require('dotenv');
const { defineConfig, devices } = require('@playwright/test');

const env = process.env.ENV || 'qa';
const localWorkers = Number.parseInt(process.env.WORKERS || '1', 10);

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
  // Local corre en un worker por default para evitar que flujos sensibles
  // de carrito/checkout se contaminen o saturen el ambiente QA.
  // Si necesitas velocidad en una corrida puntual: WORKERS=4 npm test
  workers: process.env.CI ? 1 : localWorkers,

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
    // ── Setup interactivo de OAuth (correr una vez localmente) ─────────────
    // Uso: npm run auth:setup:google | auth:setup:facebook | auth:setup:apple
    // Estos proyectos NO corren durante "npm test" — solo cuando se invocan
    // explícitamente por nombre. Requieren modo headed (siempre forzado).
    {
      name: 'setup:google',
      testMatch: '**/setup/google-auth.setup.js',
      use: { headless: false },
    },
    {
      name: 'setup:facebook',
      testMatch: '**/setup/facebook-auth.setup.js',
      use: { headless: false },
    },
    {
      name: 'setup:apple',
      testMatch: '**/setup/apple-auth.setup.js',
      use: { headless: false },
    },

    // ── Proyectos de test regulares ────────────────────────────────────────
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
