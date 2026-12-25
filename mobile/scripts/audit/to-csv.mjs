// Writes the platform audit's inventory JSON (scripts/audit/inventory.audit.ts) as CSV registers.
// node scripts/audit/to-csv.mjs <inventory folder> <docs/audits/... folder>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const [from, to] = process.argv.slice(2);
if (!from || !to) throw new Error('Usage: node scripts/audit/to-csv.mjs <inventory folder> <report folder>');
const read = (name) => JSON.parse(readFileSync(path.join(from, name), 'utf8'));
const cell = (v) => {
  const s = Array.isArray(v) ? v.join('; ') : v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const write = (name, rows, cols) => {
  writeFileSync(path.join(to, name), `${[cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n')}\n`);
  return rows.length;
};
mkdirSync(to, { recursive: true });
const counts = {
  routes: write('routes.csv', read('route-checks.json'), ['route', 'path', 'file', 'params', 'redirect', 'verdict', 'opens', 'owns']),
  items: write('nav-items.csv', read('nav-items.json'), ['id', 'portal', 'key', 'label', 'href', 'owns', 'status', 'flags']),
  checks: write('nav-item-routes.csv', read('nav-item-checks.json'), ['item', 'portal', 'label', 'status', 'kind', 'href', 'route', 'under', 'verdict']),
  collisions: write('nav-collisions.csv', read('nav-collisions.json'), ['portal', 'href', 'ids']),
};
console.log(JSON.stringify(counts));
