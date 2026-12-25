// Platform audit (docs/audits/platform-2026-12-22): the API description against the running server and the app.
//
// 1. Every operation in openapi/maple.yaml is called once, signed out, with an empty body, on a local API that runs on
//    a disposable *_design database. An answer other than the router's own 404 means the server has the route; the
//    router's 404 means the description promises a route the server lacks. A signed-out call stops at the sign-in
//    check on every private route, so nothing is written there; public routes get an empty body and refuse it.
// 2. Every /api/v1/ path written in the app's source is matched against the description, and those the description
//    lacks are then called the same way, to tell an undocumented route from a call to nothing.
//
// node scripts/audit/api-probe.mjs http://localhost:8199 <out.json>   (refuses any API that isn't on localhost)
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { load as loadYaml } from 'js-yaml';

const [api, out] = process.argv.slice(2);
if (!api || !out) throw new Error('Usage: node scripts/audit/api-probe.mjs <local API> <out.json>');
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(api)) throw new Error('The probe runs only against a local API.');
const ROOT = path.resolve(import.meta.dirname, '../..');
const ROUTER_404 = '{"detail":"Not found.","code":"not_found"}';
const PAUSE_MS = 25;

const spec = loadYaml(readFileSync(path.join(ROOT, '../openapi/maple.yaml'), 'utf8'));
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
const ops = Object.entries(spec.paths).flatMap(([p, item]) =>
  METHODS.filter((m) => item[m]).map((m) => ({ method: m.toUpperCase(), path: p, public: Array.isArray(item[m].security) && item[m].security.length === 0 })),
);
const asRegex = (p) => new RegExp(`^${p.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{[^}]+\}/g, '[^/]+')}$`);
const specPaths = Object.keys(spec.paths).map((p) => ({ p, re: asRegex(p) }));

/** A concrete address for a described path: each parameter's first allowed value, or 1. */
function concrete(p, method) {
  const item = spec.paths[p] ?? {};
  const params = [...(item.parameters ?? []), ...(item[method.toLowerCase()]?.parameters ?? [])];
  return p.replace(/\{([^}]+)\}/g, (_, name) => String(params.find((x) => x.name === name)?.schema?.enum?.[0] ?? 1));
}

async function call(method, p) {
  const url = `${api}${concrete(p, method)}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : '{}' });
    const text = (await res.text()).trim();
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 15_000));
      continue;
    }
    await new Promise((r) => setTimeout(r, PAUSE_MS));
    // A handler that finds no record answers with the same words as the router, so a 404 is checked once more with a
    // standard method the path isn't described with: the router answers 405 when it knows the path, 404 when it doesn't.
    const other = ['PATCH', 'PUT', 'DELETE', 'POST', 'GET'].find((m) => !(spec.paths[p]?.[m.toLowerCase()]) && m !== method) ?? 'PATCH';
    const again = res.status === 404 && text === ROUTER_404 ? await fetch(url, { method: other, headers: { 'content-type': 'application/json' }, body: other === 'GET' ? undefined : '{}' }) : null;
    const routerMiss = again !== null && again.status === 404 && (await again.text()).trim() === ROUTER_404;
    return { status: res.status, routerMiss, body: text.slice(0, 120) };
  }
  return { status: 429, routerMiss: false, body: 'rate limited four times' };
}

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const f = path.join(dir, n);
    return statSync(f).isDirectory() ? (n === 'mock' ? [] : walk(f)) : /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) && !n.endsWith('.d.ts') ? [f] : [];
  });
}

const described = [];
for (const op of ops) described.push({ ...op, ...(await call(op.method, op.path)) });

// The app's calls: literal paths, with ${…} and trailing query strings made into one {param} segment.
const appCalls = new Map();
for (const f of walk(path.join(ROOT, 'src'))) {
  for (const m of readFileSync(f, 'utf8').matchAll(/[`'"](\/api\/v1\/[^`'"\s]*)[`'"]/g)) {
    const p = m[1].replace(/\$\{[^}]*\}/g, '{param}').split('?')[0];
    if (!appCalls.has(p)) appCalls.set(p, new Set());
    appCalls.get(p).add(path.relative(ROOT, f));
  }
}
const calls = [];
for (const [p, files] of appCalls) {
  const full = p.endsWith('/') || p.includes('{param}') ? p : `${p}`;
  const inSpec = specPaths.some((s) => s.re.test(full.replace(/\{param\}/g, 'x')) || s.re.test(`${full}/`.replace(/\{param\}/g, 'x')));
  // A path that ends in {param} may be a prefix the code completes (`/api/v1/x/${id}/`): check it as written.
  const probe = inSpec ? null : await call('GET', full.replace(/\{param\}/g, '1'));
  calls.push({ path: p, files: [...files], inSpec, ...(probe ?? {}) });
}

writeFileSync(out, `${JSON.stringify({ described, calls }, null, 1)}\n`);
const miss = described.filter((d) => d.routerMiss);
console.log(JSON.stringify({ operations: described.length, routerMisses: miss.length, appPaths: calls.length, appPathsNotDescribed: calls.filter((c) => !c.inSpec).length, appPathsNotDescribedAndRouterMiss: calls.filter((c) => !c.inSpec && c.routerMiss).length }));
