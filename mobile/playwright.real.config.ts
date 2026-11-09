import { defineConfig } from '@playwright/test';

// The real-build tests (e2e/real): the deployment build, with no sample data, talking to the design
// API on its seeded database. `npm run test:real` exports and serves the build first
// (scripts/test-real.mjs); REAL_URL points at one that is already served.
const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: './e2e/real',
  timeout: 180_000,
  expect: { timeout: 45_000 },
  fullyParallel: false,
  workers: 1,
  // A retry would hide a count that moves between runs; the limits already allow for timing noise.
  retries: 0,
  reporter: CI ? 'github' : 'list',
  use: {
    baseURL: process.env.REAL_URL ?? 'http://localhost:8098',
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
});
