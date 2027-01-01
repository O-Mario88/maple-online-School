/**
 * The document title of each page (audit D-40, WCAG 2.4.2 Page Titled): the page's name, then Maple, so screen reader
 * users and anyone with several tabs open can tell pages apart. A menu page is named by its label in the person's menu;
 * a page opened from a list by what it is; any other page by the last named part of its address.
 */
import type { NavItem } from '@/lib/navigation';

const SUFFIX = ' · Maple';
/** The public homepage keeps the school's full name. */
const HOME = 'Maple Online School';

/**
 * Pages opened for one record, or with a name their address doesn't spell: `*` stands for the record's number or
 * slug. The first pattern that matches names the page.
 */
const NAMED: readonly (readonly [string, string])[] = [
  ['learn/assignments/*/feedback', 'Assignment feedback'],
  ['learn/assignments/*', 'Assignment'],
  ['messages/new', 'New message'],
  ['messages/*', 'Conversation'],
  ['report/*', 'Report card'],
  ['learners/*', 'Learner'],
  ['marks/*', 'Marks'],
  ['register/*', 'Register'],
  ['teach/grading/*', 'Grade submissions'],
  ['teach/assignments/new', 'New assignment'],
  ['new-assignment', 'New assignment'],
  ['network/questions/*', 'Question'],
  ['network/schools/*', 'School'],
  ['sign-in', 'Sign in'],
  ['sign-up', 'Sign up'],
];

function segments(path: string): string[] {
  return path.split(/[?#]/)[0].split('/').filter(Boolean);
}

function matches(pattern: string, parts: readonly string[]): boolean {
  const want = pattern.split('/');
  return want.length === parts.length && want.every((w, i) => w === '*' || w === parts[i]);
}

/** A menu item, or one of the pages inside it, whose address is exactly this page's. */
function menuLabel(path: string, menu: readonly NavItem[]): string | undefined {
  for (const item of menu) {
    const inside = item.sections?.find((s) => s.href === path);
    if (inside) return inside.label;
    if (item.href === path) return item.label;
  }
  return undefined;
}

/** "chart-of-accounts" → "Chart of accounts". */
function humanise(part: string): string {
  const words = decodeURIComponent(part).replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The last part of the address that names something, skipping record numbers. */
function lastName(parts: readonly string[]): string | undefined {
  return [...parts].reverse().find((p) => !/^\d+$/.test(p));
}

/** The title for the page at this address, in a menu when the person has one. */
export function pageTitle(pathname: string, menu: readonly NavItem[] | null): string {
  const path = `/${segments(pathname).join('/')}`;
  const fromMenu = menu ? menuLabel(path, menu) : undefined;
  if (fromMenu) return fromMenu + SUFFIX;
  if (path === '/') return HOME;
  const parts = segments(path);
  const named = NAMED.find(([pattern]) => matches(pattern, parts));
  if (named) return named[1] + SUFFIX;
  const last = lastName(parts);
  return last ? humanise(last) + SUFFIX : HOME;
}
