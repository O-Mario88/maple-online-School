#!/usr/bin/env node
/**
 * Runs the real-build tests (e2e/real) against a fresh export of the deployment build, with no sample
 * data. Seed the design database first (`npm run db:design`): each run copies it, starts the API on the
 * copy and removes the copy at the end, so the tests can run again and again (scripts/real-copy.mjs).
 * Set REAL_API_URL to test an API that already runs instead, as CI does on its own fresh database; add
 * REAL_URL to skip the export too. Arguments go to Playwright, e.g. `npm run test:real -- money.spec.ts`.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { copyDatabase, readEnv, startApi } from './real-copy.mjs';

const PORT = Number(process.env.REAL_TEST_PORT ?? 8098);
const OWN_API = !process.env.REAL_API_URL;
const API_PORT = Number(process.env.REAL_API_PORT ?? 8097);
const API = process.env.REAL_API_URL ?? `http://localhost:${API_PORT}`;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const API_SETTINGS = process.env.DESIGN_API_ENV_FILE ?? join(ROOT, '.local', 'design-api.env');
const START_TIMEOUT_MS = 60_000;
const POLL_MS = 500;

const env = { ...process.env, EXPO_PUBLIC_API_URL: API };
delete env.EXPO_PUBLIC_MOCK_DATA;
delete env.EXPO_PUBLIC_DESIGN_DATA;
let out;
let server;
let api;
let copy;
let status = 1;

async function waitFor(url, what) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(url)).status < 500) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  throw new Error(`${what} did not answer ${url} within ${START_TIMEOUT_MS / 1000}s`);
}

/** Copies the seeded database and starts the API on the copy; the tests' own clean-up reads the copy as well. */
function startOwnApi() {
  const settings = readEnv(API_SETTINGS);
  const seeded = process.env.DESIGN_DATABASE_URL ?? settings.DATABASE_URL;
  console.log('Copying the seeded design database for this run…');
  copy = copyDatabase(seeded);
  env.DESIGN_DATABASE_URL = copy.url;
  const log = openSync(join(out, 'api.log'), 'w');
  api = startApi({ root: ROOT, out, settings, database: copy.url, port: API_PORT, origin: process.env.REAL_URL ?? `http://localhost:${PORT}`, log });
}

function cleanUp() {
  server?.kill();
  api?.kill();
  copy?.drop();
  if (out) rmSync(out, { recursive: true, force: true });
}
// Ctrl-C reaches this program too: finish the clean-up before leaving.
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  cleanUp();
  process.exit(1);
});

try {
  out = mkdtempSync(join(tmpdir(), 'maple-real-'));
  if (OWN_API) startOwnApi();
  await waitFor(`${API}/api/health/`, 'The design API');
  let url = process.env.REAL_URL;
  if (!url) {
    const build = join(out, 'build');
    console.log(`Exporting the deployment build for ${API}…`);
    execFileSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', build], { env, stdio: 'ignore' });
    writeFileSync(join(build, 'package.json'), '{"name":"maple-real","version":"1.0.0"}\n');
    server = spawn('npx', ['expo', 'serve', build, '--port', String(PORT)], { env, stdio: 'ignore' });
    url = `http://localhost:${PORT}`;
    await waitFor(`${url}/sign-in`, 'expo serve');
  }
  try {
    execFileSync('npx', ['playwright', 'test', '-c', 'playwright.real.config.ts', ...process.argv.slice(2)], {
      env: { ...env, REAL_URL: url, REAL_API_URL: API },
      stdio: 'inherit',
    });
    status = 0;
  } catch {
    status = 1; // Playwright has printed the failures.
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
} finally {
  cleanUp();
  process.exit(status);
}
