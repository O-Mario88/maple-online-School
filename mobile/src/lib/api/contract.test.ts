/**
 * Every API address the app calls is described in openapi/maple.yaml, the contract the API types are generated from
 * (audit D-06). A call the description lacks has hand-written types nobody checks against the server.
 */
import { readdirSync, readFileSync, statSync } from 'fs';
import path from 'path';

const SRC = path.resolve(__dirname, '../..');
const SPEC = path.resolve(SRC, '../../openapi/maple.yaml');

/** Addresses the description rightly leaves out, each with why. */
const NOT_DESCRIBED: readonly { prefix: string; why: string }[] = [
  // Served by /api/v1/site/assets/{key}, whose key holds slashes (learner/hero.png).
  { prefix: '/api/v1/site/assets/', why: 'one described route whose key spans folders' },
  // Mounted only on the design database build (DESIGN_PAGES), never in a real deployment.
  { prefix: '/api/v1/design/', why: 'design build only' },
];

/** Prefixes the code completes (`${PREFIX}${rest}`): each completed address is checked where it is written. */
const PREFIXES: ReadonlySet<string> = new Set(['/api/v1/teacher/', '/api/v1/learner/', '/api/v1/library/']);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) return name === 'mock' ? [] : sources(file);
    return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) && !name.endsWith('.d.ts') ? [file] : [];
  });
}

const asCall = (address: string): string => address.replace(/\$\{[^}]*\}/g, '{param}').split('?')[0];

/** A file's own address names: `const base = `${API_URL}/api/v1/x/`` or `const at = (id) => `/api/v1/x/${id}``. */
function addressNames(text: string): Map<string, string> {
  const names = new Map<string, string>();
  const defs = /const (\w+)\s*=\s*(?:\([^)]*\)(?:\s*:\s*\w+)?\s*=>\s*)?[`'"](?:\$\{\w+\})?(\/api\/v1\/[^`'"\s]*)[`'"]/g;
  for (const m of text.matchAll(defs)) names.set(m[1], m[2]);
  return names;
}

/** The app's calls, with each `${…}` made one path segment and any query string dropped. */
function appCalls(): Map<string, string> {
  const calls = new Map<string, string>();
  const add = (call: string, file: string) => {
    if (!calls.has(call)) calls.set(call, path.relative(SRC, file));
  };
  for (const file of sources(SRC)) {
    const text = readFileSync(file, 'utf8');
    // An address built on one of the file's own names (`${booksPrefix(school)}/expenses/`); a name that is only
    // ever completed so is a prefix, not an address.
    const names = addressNames(text);
    const prefixes = new Set<string>();
    for (const m of text.matchAll(/`\$\{(\w+)(?:\([^)]*\))?\}([^`\s]*)`/g)) {
      const base = names.get(m[1]);
      if (!base || !m[2]) continue;
      prefixes.add(base);
      add(asCall(base + m[2]), file);
    }
    // A literal address, or one written after the API's base (`${API_URL}/api/v1/…`).
    for (const m of text.matchAll(/(?:[`'"]|\$\{\w+\})(\/api\/v1\/[^`'"\s]*)[`'"]/g)) {
      if (!(prefixes.has(m[1]) && !m[1].endsWith('/'))) add(asCall(m[1]), file);
    }
  }
  return calls;
}

function describedPaths(): RegExp[] {
  const spec = readFileSync(SPEC, 'utf8');
  return [...spec.matchAll(/^ {2}(\/api\/v1\/[^:\s]*):\s*$/gm)].map(
    (m) => new RegExp(`^${m[1].replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{[^}]+\\?\}/g, '[^/]+')}$`),
  );
}

/** Whether a call matches a described path; a call ending in {param} may be a query string (`/x/${qs}`) on `/x/`. */
function isDescribed(call: string, described: readonly RegExp[]): boolean {
  const candidates = [call, call.endsWith('/') ? call : `${call}/`];
  if (call.endsWith('/{param}')) candidates.push(call.slice(0, -'{param}'.length));
  return candidates.some((c) => described.some((re) => re.test(c.replace(/\{param\}/g, 'x'))));
}

describe('the API description', () => {
  test('describes every address the app calls', () => {
    const described = describedPaths();
    const missing = [...appCalls()]
      .filter(([call]) => !PREFIXES.has(call) && !NOT_DESCRIBED.some((n) => call.startsWith(n.prefix)))
      .filter(([call]) => !isDescribed(call, described))
      .map(([call, file]) => `${call}  (${file})`);
    expect(missing).toEqual([]);
  });

  // A learner under 18 signs up and waits for a parent or guardian to agree (D5); only a learner onboarded by
  // someone else is still refused under 18.
  test('says a learner under 18 may sign up and waits for guardian consent', () => {
    const text = readFileSync(SPEC, 'utf8');
    const schema = text.slice(text.indexOf('\n    SignUpInput:\n') + 1);
    const next = schema.slice(1).search(/\n {4}\w+:\n/);
    const block = next < 0 ? schema : schema.slice(0, next + 1);
    const birth = /date_of_birth:[\s\S]*?description: "([^"]*)"/.exec(block)?.[1] ?? '';
    expect(birth).not.toMatch(/refused|under_18_invite_required/);
    expect(birth).toMatch(/guardian/);
  });
});
