/**
 * Audit D-44: every fixed address the class Q&A frames open has a page. The desk frame's Settings button and both
 * frames' account chip went to /settings and /profile, which the app has no page for.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const APP = path.join(__dirname, '..', '..', '..', 'app');
const FRAMES = ['QaDeskFrame.tsx', 'QaPhoneFrame.tsx'];

/** Route folders, with expo-router's (group) folders left out of the address. */
function hasPage(address: string): boolean {
  const parts = address.split('?')[0].split('/').filter(Boolean);
  const search = (dir: string, rest: string[]): boolean => {
    const groups = readdirSync(dir).filter((d) => /^\(.+\)$/.test(d) && statSync(path.join(dir, d)).isDirectory());
    if (groups.some((g) => search(path.join(dir, g), rest))) return true;
    if (rest.length === 0) return existsSync(path.join(dir, 'index.tsx'));
    const [head, ...tail] = rest;
    if (tail.length === 0 && existsSync(path.join(dir, `${head}.tsx`))) return true;
    return existsSync(path.join(dir, head)) && statSync(path.join(dir, head)).isDirectory() && search(path.join(dir, head), tail);
  };
  return search(APP, parts);
}

test.each(FRAMES)('every address %s opens has a page', (file) => {
  const source = readFileSync(path.join(__dirname, file), 'utf8');
  const addresses = [...source.matchAll(/router\.push\('([^']+)'/g)].map((m) => m[1]);
  expect(addresses.length).toBeGreaterThan(0);
  expect(addresses.filter((a) => !hasPage(a))).toEqual([]);
});
