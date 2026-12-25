// Platform audit (docs/audits/platform-2026-12-22): who can read what, measured.
//
// Signs in once as each design account and calls every GET operation in openapi/maple.yaml, reading nothing but the
// status. {school} and {institution} are school 1 (Kampala Hill, where the learner, teacher, parent, head and
// registrar belong); ONBOARDING is the head of school 19 only, so each of its answers on school 1 tests isolation
// between schools. Any other parameter is 1, the design learner. Each answer is set against the area's owner by
// address, and every 2xx outside the owner is listed for a person to judge. GET only: nothing is written.
//
// DESIGN_PASSWORD=… node scripts/audit/permission-matrix.mjs http://localhost:8199 <accounts.env> <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { load as loadYaml } from 'js-yaml';

const [api, accountsFile, out] = process.argv.slice(2);
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(api ?? '')) throw new Error('The matrix runs only against a local API.');
const ROOT = path.resolve(import.meta.dirname, '../..');
const password = process.env.DESIGN_PASSWORD;
if (!password) throw new Error('Set DESIGN_PASSWORD.');
const accounts = Object.fromEntries(
  readFileSync(accountsFile, 'utf8').split('\n').map((l) => /^DESIGN_([A-Z0-9_]+)_EMAIL=(.*)$/.exec(l.trim())).filter(Boolean).map((m) => [m[1], m[2]]),
);
const ROLES = ['STUDENT', 'INDEPENDENT', 'PARENT', 'TEACHER', 'ACCOUNTANT', 'INSTITUTION', 'ONBOARDING', 'EXAM_OFFICER', 'ADMIN'];

/** The area an address belongs to, and the accounts that own it. */
const OWNERS = [
  [/^\/api\/v1\/command\//, 'command', ['ADMIN']],
  [/^\/api\/v1\/(schools|institutions)\/\{(school|institution|id)\}\//, 'school', ['INSTITUTION', 'ACCOUNTANT', 'TEACHER', 'EXAM_OFFICER']],
  [/^\/api\/v1\/family\//, 'family', ['PARENT']],
  [/^\/api\/v1\/teacher\//, 'teacher', ['TEACHER']],
  [/^\/api\/v1\/learner\//, 'learner', ['STUDENT', 'INDEPENDENT']],
];

async function signIn(role) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`${api}/api/v1/auth/token/`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: accounts[role], password }) });
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 61_000));
      continue;
    }
    if (!res.ok) throw new Error(`${role} could not sign in (${res.status}).`);
    return (await res.json()).access;
  }
  throw new Error(`${role} was rate limited four times.`);
}

const spec = loadYaml(readFileSync(path.join(ROOT, '../openapi/maple.yaml'), 'utf8'));
const gets = Object.entries(spec.paths).filter(([, item]) => item.get).map(([p, item]) => ({ path: p, public: Array.isArray(item.get.security) && item.get.security.length === 0, params: [...(item.parameters ?? []), ...(item.get.parameters ?? [])] }));
const concrete = (op) => op.path.replace(/\{([^}]+)\}/g, (_, name) => String(op.params.find((x) => x.name === name)?.schema?.enum?.[0] ?? 1));

const tokens = {};
for (const role of ROLES) tokens[role] = await signIn(role);

const rows = [];
for (const op of gets) {
  const owner = OWNERS.find(([re]) => re.test(op.path));
  const row = { path: op.path, public: op.public, area: owner?.[1] ?? 'other', owners: owner?.[2] ?? [], status: {} };
  for (const role of ROLES) {
    const res = await fetch(`${api}${concrete(op)}`, { headers: { authorization: `Bearer ${tokens[role]}` } });
    await res.arrayBuffer();
    row.status[role] = res.status;
  }
  row.outsideOwner = owner ? ROLES.filter((r) => !owner[2].includes(r) && row.status[r] < 300) : [];
  rows.push(row);
}
writeFileSync(out, `${JSON.stringify(rows, null, 1)}\n`);
const flagged = rows.filter((r) => r.outsideOwner.length);
console.log(JSON.stringify({ gets: rows.length, flagged: flagged.length, serverErrors: rows.filter((r) => Object.values(r.status).some((s) => s >= 500)).length }));
