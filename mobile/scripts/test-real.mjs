#!/usr/bin/env node
/**
 * Runs the real-build tests (e2e/real) against a fresh export of the deployment build, with no sample
 * data, pointed at the design API (REAL_API_URL, default http://localhost:8088). Start the API on the
 * design database first (`npm run db:design`, then the API with .local/design-api.env). With REAL_URL
 * set, it skips the export and tests the build already served there. Arguments go to Playwright, e.g.
 * `npm run test:real -- money.spec.ts`.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = Number(process.env.REAL_TEST_PORT ?? 8098);
const API = process.env.REAL_API_URL ?? 'http://localhost:8088';
const START_TIMEOUT_MS = 60_000;
const POLL_MS = 500;

const env = { ...process.env, EXPO_PUBLIC_API_URL: API };
delete env.EXPO_PUBLIC_MOCK_DATA;
delete env.EXPO_PUBLIC_DESIGN_DATA;
let out;
let server;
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

try {
  await waitFor(`${API}/api/health/`, 'The design API');
  let url = process.env.REAL_URL;
  if (!url) {
    out = mkdtempSync(join(tmpdir(), 'maple-real-'));
    console.log(`Exporting the deployment build for ${API}…`);
    execFileSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', out], { env, stdio: 'ignore' });
    writeFileSync(join(out, 'package.json'), '{"name":"maple-real","version":"1.0.0"}\n');
    server = spawn('npx', ['expo', 'serve', out, '--port', String(PORT)], { env, stdio: 'ignore' });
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
  server?.kill();
  if (out) rmSync(out, { recursive: true, force: true });
  process.exit(status);
}
