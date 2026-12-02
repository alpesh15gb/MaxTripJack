import { defineConfig, devices } from '@playwright/test';

// This suite serves the real production UI, but all browser API requests and
// the payment SDK are intercepted by tests/browser/fixtures.ts. No credentials,
// database, live supplier inventory or real payment is needed.
const baseURL = 'http://127.0.0.1:3100';

export default defineConfig({
  testDir: './tests/browser',
  testMatch: '**/*.spec.ts',
  testIgnore: ['**/checkout-unavailable.spec.ts','**/payglocal.spec.ts'],
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  outputDir: 'test-results',
  use: {
    baseURL,
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop-1440', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } } },
    { name: 'mobile-390', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 } },
  ],
  webServer: {
    command: 'node --import tsx --import ./tests/package-ssr-fetch.mts node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3100',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { NEXT_TELEMETRY_DISABLED: '1', PAYMENT_PROVIDER:'RAZORPAY', RAZORPAY_KEY_ID:'rzp_test_SYNTHETICONLY', RAZORPAY_KEY_SECRET:'synthetic-browser-fixture-not-a-credential', MAX_AI_ENABLED:'true', MAX_AI_BASE_URL:'http://127.0.0.1:1/v1', MAX_AI_API_KEY:'synthetic-max-ai-browser-key', MAX_AI_CONVERSATION_SECRET:'synthetic-max-ai-conversation-secret-for-browser-tests', TRIPJACK_CABS_API_KEY:'synthetic-cabs-browser-key', TRIPJACK_CABS_PAY_USER_ID:'617306' },
  },
});
