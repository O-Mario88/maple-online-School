/// <reference types="node" />
/**
 * Which source files a deployment build shows, for the guards that read source text (the toast guard
 * and the content lint in lib/design-system). A file counts when it is:
 * - a route the real build shows: e2e/real/shown-routes.json, from the audit's route crawl (every route
 *   whose page showed content, an empty state, an error or a redirect rather than "Coming soon");
 * - a shared component, sign-in or messages; or
 * - imported by one of those, or by a real-data screen (a Live* file), directly or not.
 * A route that also draws sample data imports its sample screens too. By the repo's naming, those are
 * the `…Desk` and `…Phone` views; they are skipped unless the route's own Live… function draws them on
 * real data (as /learn/schools does). Sample data (`mock` folders) never ships.
 * When a page moves from "Coming soon" to real, add its route to shown-routes.json.
 */
import fs from 'fs';
import path from 'path';

export const SRC = path.resolve(__dirname, '..', 'src');

/** Every source file under src, without tests, type declarations or sample data. */
export function sourceFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'mock' && entry.name !== 'node_modules') walk(full);
      } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
        out.push(full);
      }
    }
  };
  walk(SRC);
  return out;
}

const SHOWN_ROUTES = new Set<string>(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'e2e', 'real', 'shown-routes.json'), 'utf8')));

/** The address a route file answers, e.g. app/(app)/learn/assignments/[id].tsx → /learn/assignments/[id]. */
function routeOf(rel: string): string | null {
  if (!rel.startsWith('app/') || !rel.endsWith('.tsx')) return null;
  const parts = rel.slice('app/'.length, -'.tsx'.length).split('/').filter((s) => !/^\(.*\)$/.test(s));
  if (parts.at(-1) === 'index') parts.pop();
  return `/${parts.join('/')}`;
}

const isShownRoute = (rel: string) => SHOWN_ROUTES.has(routeOf(rel) ?? '');
const isLiveScreen = (rel: string) => /(^|\/)Live[A-Z]\w*\.tsx$/.test(rel);

/** A page or part a real build shows, judged from its path alone. */
function alwaysShown(rel: string): boolean {
  return rel.startsWith('components/') || rel.startsWith('features/auth/') || rel.startsWith('features/messages/') || isShownRoute(rel);
}

/** Roots: real-data screens, shared parts, and the routes the real build shows. */
const isRoot = (rel: string) => isLiveScreen(rel) || alwaysShown(rel);

/** A route that draws sample data in one branch (sample build) and real data in another. */
const branchesOnSample = (rel: string, text: string) => rel.startsWith('app/') && /mockData\(|\bLive[A-Z]\w*/.test(text);

/** Names a sample screen goes by: `…Desk`, `…Phone`, and constants such as `SPEED_GRADER_REF_WIDTH`. */
const isSampleName = (name: string) => /(Desk|Phone)$/.test(name) || /^[A-Z][A-Z0-9_]+$/.test(name);

/** The bodies of the route's own Live… functions, where sample-named views may be drawn on real data. */
const liveBodies = (text: string) => [...text.matchAll(/function Live[A-Z]\w*\([^]*?\n\}/g)].map((m) => m[0]).join('\n');

const IMPORT = /(?:import|export)\s*(?:type\s+)?([^'"]*?)\s*from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
const EXTENSIONS = ['', '.tsx', '.ts', '.web.tsx', '.web.ts', '/index.tsx', '/index.ts'];

/** The local names an import clause binds: `A, { B, C as D }` → A, B, D. */
const namesIn = (clause: string) =>
  clause
    .replace(/[{}*]/g, ' ')
    .split(',')
    .map((part) => part.trim().split(/\s+as\s+/).pop() ?? '')
    .filter((name) => /^\w+$/.test(name));

/** The source files one file imports (the `@/` alias and relative paths; packages are skipped). */
function importsOf(file: string, text: string, known: ReadonlySet<string>): string[] {
  const sampleRoute = branchesOnSample(path.relative(SRC, file), text);
  const live = sampleRoute ? liveBodies(text) : '';
  return [...text.matchAll(IMPORT)].flatMap((m) => {
    const spec = m[2] ?? m[3];
    if (sampleRoute && m[1] !== undefined) {
      const names = namesIn(m[1]);
      const drawnLive = names.some((n) => new RegExp(`\\b${n}\\b`).test(live));
      if (names.length > 0 && names.every(isSampleName) && !drawnLive) return [];
    }
    let base: string;
    if (spec.startsWith('@/')) base = path.join(SRC, spec.slice(2));
    else if (spec.startsWith('.')) base = path.resolve(path.dirname(file), spec);
    else return [];
    const hit = EXTENSIONS.map((ext) => base + ext).find((candidate) => known.has(candidate));
    return hit ? [hit] : [];
  });
}

/** The files a deployment build shows, as paths relative to src. */
export function shippedFiles(): string[] {
  const all = sourceFiles();
  const known = new Set(all);
  const queue = all.filter((f) => isRoot(path.relative(SRC, f)));
  const shipped = new Set<string>();
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (shipped.has(file)) continue;
    shipped.add(file);
    queue.push(...importsOf(file, fs.readFileSync(file, 'utf8'), known));
  }
  return [...shipped].map((f) => path.relative(SRC, f)).sort();
}
