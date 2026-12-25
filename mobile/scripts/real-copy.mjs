/**
 * A copy of the seeded design database for one run of the real-build tests, with its own API. The tests expect the
 * figures the seed stores and some of them save records, so a second run on the same database would fail on what the
 * first one left (audit finding F-023). The seeded database is only read.
 */
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const DESIGN_NAME = /_design$/;

/** KEY=value lines, as .local/design-api.env holds them. */
export function readEnv(file) {
  return Object.fromEntries(
    readFileSync(file, 'utf8')
      .split('\n')
      .map((line) => /^([A-Z0-9_]+)=(.*)$/.exec(line.trim()))
      .filter(Boolean)
      .map((m) => [m[1], m[2].replace(/^['"]|['"]$/g, '')]),
  );
}

function withName(url, name) {
  const copy = new URL(url);
  copy.pathname = `/${name}`;
  return copy.toString();
}

/** Copies the seeded database beside itself; the returned drop removes the copy and nothing else. */
export function copyDatabase(seeded) {
  const from = new URL(seeded).pathname.slice(1);
  if (!DESIGN_NAME.test(from)) throw new Error(`${from} doesn't end in _design, so it may hold real data. The tests only copy a seeded design database.`);
  const name = from.replace(DESIGN_NAME, `_run${process.pid}_design`);
  const url = withName(seeded, name);
  const admin = withName(seeded, 'postgres');
  const psql = (target, ...args) => execFileSync('psql', [target, '-q', '-v', 'ON_ERROR_STOP=1', ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
  psql(admin, '-c', `CREATE DATABASE "${name}"`);
  const drop = () => psql(admin, '-c', `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  try {
    execFileSync('bash', ['-o', 'pipefail', '-c', 'pg_dump --no-owner "$1" | psql "$2" -q -v ON_ERROR_STOP=1 > /dev/null', 'copy', seeded, url], { stdio: ['ignore', 'ignore', 'inherit'] });
  } catch (error) {
    drop();
    throw error;
  }
  return { url, drop };
}

/** Builds the API and runs it on the copy, letting the served build at origin call it. */
export function startApi({ root, out, settings, database, port, origin, log }) {
  const binary = join(out, 'maple-api');
  execFileSync('go', ['build', '-o', binary, './cmd/maple-api'], { cwd: join(root, 'api'), stdio: 'inherit' });
  const env = { ...process.env, ...settings, DATABASE_URL: database, MAPLE_ADDR: `:${port}`, CORS_ORIGINS: origin };
  return spawn(binary, [], { cwd: join(root, 'api'), env, stdio: ['ignore', log, log] });
}
