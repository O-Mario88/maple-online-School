/** Every page the server sends people to exists: a notice, an email or a support card never opens "Page not found". */
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { join, resolve } from 'path';

const PAGES = resolve(__dirname, '../app');
const SERVER = resolve(__dirname, '../../../api/internal');

function filesIn(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesIn(path) : [path];
  });
}

/** The app's pages as patterns: groups such as (app) are not in an address, and [id] stands for anything. */
const pages = filesIn(PAGES)
  .filter((path) => path.endsWith('.tsx') && !/_layout|\+/.test(path))
  .map((path) => path.slice(PAGES.length).replace(/\.tsx$/, '').replace(/\/\([^)]+\)/g, '').replace(/\/index$/, '') || '/')
  // A teacher's own address is /their-name, so it would match every one-word link, also one to no page at all.
  .filter((page) => !/^\/\[[^/]+\]$/.test(page))
  .map((page) => new RegExp(`^${page.replace(/\[[^\]]+\]/g, '[^/]+')}$`));

/** Links in the server's code: `Link: "/learn/plan"`, `link = "/teach/squads?squad=" + id`, `Sprintf("/marks/%d", …)`. */
function linksIn(path: string): string[] {
  const code = readFileSync(path, 'utf8');
  return [...code.matchAll(/[Ll]ink:?\s*:?=?\s*(?:fmt\.Sprintf\()?"(\/[^"]*)"(\s*\+)?/g)].map(([, link, more]) => {
    const page = link.split('?')[0].replace(/%[a-z]/g, '1');
    return more && !link.includes('?') && page.endsWith('/') ? `${page}1` : page;
  });
}

test('every link in the server opens a page of the app', () => {
  expect(existsSync(SERVER)).toBe(true);
  const links = filesIn(SERVER)
    .filter((path) => path.endsWith('.go') && !path.endsWith('_test.go'))
    .flatMap((path) => linksIn(path).map((link) => ({ link, from: path.slice(SERVER.length + 1) })));

  expect(links.length).toBeGreaterThan(50);
  expect(links.filter(({ link }) => !pages.some((page) => page.test(link === '/' ? '/' : link.replace(/\/$/, ''))))).toEqual([]);
});
