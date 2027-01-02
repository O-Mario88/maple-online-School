/**
 * The platform audit's navigation inventory (docs/audits/platform-2026-12-22): every Expo route file as the path it
 * serves, every item of every portal registry (learner, teacher, both parents', school, Command) with the routes it
 * owns, and the two reconciled both ways: each item's routes against the route files, and each route file against the
 * items that own it. Run with `npx jest --config scripts/audit/jest.config.js`; AUDIT_OUT names the folder to write.
 * It reads the registries as the app does and changes nothing.
 */
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

import { navFor, parentHomeMenu, PORTALS, type NavItem } from '@/lib/navigation';
import { SCHOOL_NAV_ITEMS } from '@/features/school/navigation/school-navigation';
import { COMMAND_NAV_ITEMS } from '@/features/command/navigation/command-navigation';

const APP = path.resolve(__dirname, '../../src/app');
const OUT = process.env.AUDIT_OUT ?? path.resolve(__dirname, '../../../.local/audit');

interface Route {
  id: string;
  file: string;
  path: string;
  params: string[];
  layout: boolean;
  /** Where a route that only forwards sends its visitor (an old link kept working). */
  redirect: string | null;
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

/** The URL an Expo Router file serves: groups dropped, index folded, [x] as :x, [...x] as *x. */
function routeOf(file: string): Route {
  const rel = path.relative(APP, file).replace(/\.tsx$/, '');
  const parts = rel.split(path.sep).filter((p) => !/^\(.*\)$/.test(p));
  const last = parts[parts.length - 1];
  const layout = last === '_layout' || last === '+html' || last.startsWith('+');
  const segs = parts.filter((p, i) => !(i === parts.length - 1 && (p === 'index' || p === '_layout')));
  const params: string[] = [];
  const url = segs.map((s) => {
    const rest = /^\[\.\.\.(.+)\]$/.exec(s);
    if (rest) return params.push(rest[1]), `*${rest[1]}`;
    const one = /^\[(.+)\]$/.exec(s);
    if (one) return params.push(one[1]), `:${one[1]}`;
    return s;
  });
  const body = readFileSync(file, 'utf8');
  const to = /export default function \w+\(\)\s*(?::\s*[\w.]+\s*)?\{\s*return\s*<Redirect\s+href=\{?['"`]([^'"`]+)['"`]/.exec(body);
  const redirect = to ? to[1] : null;
  return { id: `R-${rel}`, file: `src/app/${rel}.tsx`, path: `/${url.join('/')}`.replace(/\/$/, '') || '/', params, layout, redirect };
}

/** Whether a concrete href (query and hash dropped) is served by a route pattern. */
function serves(route: Route, href: string): boolean {
  const want = href.split(/[?#]/)[0].replace(/\/$/, '') || '/';
  const a = route.path.split('/');
  const b = want.split('/');
  for (let i = 0; i < a.length; i++) {
    if (a[i]?.startsWith('*')) return true;
    if (i >= b.length) return false;
    if (a[i].startsWith(':')) continue;
    if (a[i] !== b[i]) return false;
  }
  return a.length === b.length;
}

/** The route Expo Router picks for a concrete href: static segments win over [params], [params] over [...rest]. */
function resolve(pages: readonly Route[], href: string): Route | undefined {
  const score = (r: Route) => r.path.split('/').reduce((n, seg) => n * 3 + (seg.startsWith('*') ? 0 : seg.startsWith(':') ? 1 : 2), 0);
  return pages.filter((r) => serves(r, href)).sort((x, y) => score(y) - score(x))[0];
}

/** Whether an item's href or owned path covers a route: the route it opens, or any route under it (as menus light). */
function covers(pages: readonly Route[], route: Route, href: string): boolean {
  const base = href.split(/[?#]/)[0].replace(/\/$/, '') || '/';
  return resolve(pages, href) === route || (base !== '/' && route.path.startsWith(`${base}/`));
}

interface Item {
  id: string;
  portal: string;
  key: string;
  label: string;
  href: string;
  owns: string[];
  status: string;
  flags: string[];
}

function fromNav(portal: string, items: readonly NavItem[], mock: boolean): Item[] {
  return items.flatMap((i) => {
    const own: Item = {
      id: `N-${portal}${mock ? '-design' : ''}-${i.key}`,
      portal: `${portal}${mock ? ' (design build)' : ''}`,
      key: i.key,
      label: i.label,
      href: i.href,
      owns: [...(i.also ?? [])],
      status: i.preview ? 'preview' : 'available',
      flags: [i.group && `group:${i.group}`, i.needs && `needs:${i.needs}`, i.personalOnly && 'personalOnly', i.designHref && `designHref:${i.designHref}`].filter(Boolean) as string[],
    };
    return [own, ...fromNav(portal, (i.sections ?? []).filter((s) => s.key !== i.key), mock).map((c) => ({ ...c, flags: [...c.flags, `inside ${i.key}`] }))];
  });
}

test('writes the navigation inventory', () => {
  const routes = walk(APP).filter((f) => f.endsWith('.tsx')).map(routeOf).sort((x, y) => x.path.localeCompare(y.path));
  const pages = routes.filter((r) => !r.layout);
  const items: Item[] = [
    ...PORTALS.filter((p) => p !== 'school' && p !== 'command').flatMap((p) => fromNav(p, navFor(p, false), false)),
    ...fromNav('parent-independent', parentHomeMenu(false), false),
    ...SCHOOL_NAV_ITEMS.map((i) => ({ id: `N-school-${i.id}`, portal: 'school', key: i.id, label: i.label, href: i.href, owns: [...(i.aliases ?? []).filter((a) => a.startsWith('/'))], status: i.status, flags: [i.parent && `group:${i.parent}`, i.permission && `permission:${i.permission}`, i.unavailableReason && `reason:${i.unavailableReason}`].filter(Boolean) as string[] })),
    ...COMMAND_NAV_ITEMS.map((i) => ({ id: `N-command-${i.id}`, portal: 'command', key: i.id, label: i.label, href: i.href, owns: [...(i.aliases ?? []).filter((a) => a.startsWith('/'))], status: i.status, flags: [i.parent && `group:${i.parent}`, i.subsection && `subsection:${i.subsection}`, i.permission && `permission:${i.permission}`, `placement:${i.placement}`, i.unavailableReason && `reason:${i.unavailableReason}`].filter(Boolean) as string[] })),
  ];
  // Each item's href and owned paths against the route files.
  const itemChecks = items.flatMap((i) =>
    [i.href, ...i.owns].map((href) => {
      const to = resolve(pages, href);
      const under = href === i.href ? [] : pages.filter((r) => covers(pages, r, href) && r !== to);
      const ok = to ?? under[0];
      return { item: i.id, portal: i.portal, label: i.label, status: i.status, href, kind: href === i.href ? 'href' : 'owns', route: to?.path ?? null, under: under.map((r) => r.path), verdict: ok ? (to?.path.includes(':') && !href.includes(to.path) ? 'DYNAMIC ROUTE' : 'ROUTE') : 'NO ROUTE' };
    }),
  );
  // Each page route against the items that open or own it.
  const routeChecks = pages.map((r) => {
    const opens = items.filter((i) => resolve(pages, i.href) === r);
    const owns = items.filter((i) => !opens.includes(i) && [i.href, ...i.owns].some((h) => covers(pages, r, h)));
    const verdict = opens.length ? 'OPENED BY MENU' : owns.length ? 'OWNED BY MENU ITEM' : r.redirect ? 'REDIRECT' : 'NO MENU OWNER';
    return { route: r.id, path: r.path, file: r.file, params: r.params, redirect: r.redirect, opens: opens.map((o) => o.id), owns: owns.map((o) => o.id), verdict };
  });
  // Same href inside one portal.
  const byPortal = new Map<string, Map<string, string[]>>();
  for (const i of items) {
    const m = byPortal.get(i.portal) ?? new Map<string, string[]>();
    m.set(i.href, [...(m.get(i.href) ?? []), i.id]);
    byPortal.set(i.portal, m);
  }
  const collisions = [...byPortal].flatMap(([portal, m]) => [...m].filter(([, ids]) => ids.length > 1).map(([href, ids]) => ({ portal, href, ids })));

  mkdirSync(OUT, { recursive: true });
  writeFileSync(path.join(OUT, 'routes.json'), `${JSON.stringify(routes, null, 1)}\n`);
  writeFileSync(path.join(OUT, 'nav-items.json'), `${JSON.stringify(items, null, 1)}\n`);
  writeFileSync(path.join(OUT, 'nav-item-checks.json'), `${JSON.stringify(itemChecks, null, 1)}\n`);
  writeFileSync(path.join(OUT, 'route-checks.json'), `${JSON.stringify(routeChecks, null, 1)}\n`);
  writeFileSync(path.join(OUT, 'nav-collisions.json'), `${JSON.stringify(collisions, null, 1)}\n`);
  expect(routes.length).toBeGreaterThan(0);
  expect(items.length).toBeGreaterThan(0);
});
