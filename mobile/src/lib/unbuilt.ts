/**
 * The routes a real build doesn't serve yet: each answers "Page not found" there (D2, T-06). Kept apart
 * from served.ts with no imports, so the real-build tests (e2e/real) read the same list the app does.
 */

/** Path patterns as the route files name them; `[x]` stands for one segment. */
export const UNBUILT: readonly string[] = [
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
  // Old addresses that only redirect into a held page.
  '/command/payouts',
  '/command/revenue',
  '/consent',
  '/counseling/[session]',
  '/design-system',
  '/digest',
  '/event',
  '/guardian-consent',
  '/learn/billing',
  '/learn/live-room',
  '/p/digest/[token]',
  '/pay',
  '/pay/[token]',
  '/qr-login',
  '/qr-sign-in',
  '/schools/pricing',
  '/shorts',
  '/universities',
  '/universities/[slug]',
  '/verify',
];

function matches(pattern: string, path: string): boolean {
  const want = pattern.split('/');
  const got = path.split('/');
  return want.length === got.length && want.every((seg, i) => (seg.startsWith('[') ? got[i] !== '' : seg === got[i]));
}

/** Whether a path (no query) is one a real build doesn't serve. */
export function isUnbuiltPath(path: string): boolean {
  return UNBUILT.some((pattern) => matches(pattern, path));
}
