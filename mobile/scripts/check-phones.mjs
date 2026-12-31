/**
 * Builds the iPhone and Android bundles as a release does, so a fault that only the phone apps have is found here and
 * not on the day of a release. Nothing is kept. `npm run check:phones`, or `npm run check:phones -- ios` for one.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const asked = process.argv.slice(2);
const platforms = asked.length ? asked : ['ios', 'android'];
const out = mkdtempSync(join(tmpdir(), 'maple-phones-'));
let failed = false;
try {
  for (const platform of platforms) {
    const run = spawnSync('npx', ['expo', 'export', '-p', platform, '--output-dir', join(out, platform)], {
      encoding: 'utf8',
      env: { EXPO_PUBLIC_API_URL: 'https://api.example.test', ...process.env, CI: '1', EXPO_NO_TELEMETRY: '1' },
    });
    if (run.status === 0) {
      console.log(`${platform}: builds.`);
    } else {
      failed = true;
      console.error(`${platform}: does not build.\n${`${run.stdout}${run.stderr}`.split('\n').slice(-25).join('\n')}`);
    }
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
