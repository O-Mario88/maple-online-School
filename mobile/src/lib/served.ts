/**
 * The routes a real build doesn't serve yet: each answers "Page not found" there (D2, T-06), so
 * nothing in a real build may link to one. Sample builds draw every route, so they link freely.
 * The route manifest (T-15) replaces this list with a `served` flag on each route.
 */
import type { Href } from 'expo-router';

import { MOCK_DATA } from './mock';

/** Path patterns as the route files name them; `[x]` stands for one segment, `/[handle]` for "/@name". */
export const UNBUILT: readonly string[] = [
  '/[handle]',
  '/claim-child',
  '/classroom/[slug]',
  '/command/finance/accounting',
  '/command/finance/contracts',
  '/command/finance/expenses',
  '/command/finance/forecast',
  '/command/finance/integrations',
  '/command/finance/invoices',
  '/command/finance/payouts',
  '/command/finance/payroll',
  '/command/finance/profitability',
  '/command/finance/receivables',
  '/command/finance/reports',
  '/command/finance/revenue',
  '/command/finance/revenue-recognition',
  '/command/finance/settlements',
  '/command/finance/subscriptions',
  '/command/finance/tax',
  '/command/finance/teacher-payables',
  '/command/finance/transactions',
  '/consent',
  '/counseling/[session]',
  '/courses/[slug]',
  '/design-system',
  '/digest',
  '/event',
  '/explore',
  '/get-started',
  '/guardian-consent',
  '/help',
  '/learn/billing',
  '/learn/live-room',
  '/live/[slug]',
  '/p/digest/[token]',
  '/past-papers/[board]/[subject]/[year]',
  '/pay',
  '/pay/[token]',
  '/qr-login',
  '/qr-sign-in',
  '/schools',
  '/schools/pricing',
  '/shorts',
  '/universities',
  '/universities/[slug]',
  '/verify',
  '/welcome',
];

function pathOf(href: Href): string {
  const raw = typeof href === 'string' ? href : String(href.pathname);
  const path = raw.split(/[?#]/)[0];
  return path.length > 1 ? path.replace(/\/$/, '') : path;
}

function matches(pattern: string, path: string): boolean {
  if (pattern === '/[handle]') return /^\/@[^/]+$/.test(path);
  const want = pattern.split('/');
  const got = path.split('/');
  return want.length === got.length && want.every((seg, i) => (seg.startsWith('[') ? got[i] !== '' : seg === got[i]));
}

/** Whether a real build serves the page a link goes to. Sample builds serve every page. */
export function isServed(href: Href, sample: boolean = MOCK_DATA): boolean {
  if (sample) return true;
  const path = pathOf(href);
  return !UNBUILT.some((pattern) => matches(pattern, path));
}
