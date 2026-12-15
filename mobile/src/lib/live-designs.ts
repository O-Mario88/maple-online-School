/**
 * Designed pages that also run in real builds, on real data. They draw their own frame
 * (top bar and sidebar), so the app shell leaves its own out, as it does in design builds.
 * Add a path here when its designed view is wired to the API.
 */
const LIVE_DESIGN_PATHS: readonly string[] = [
  '/admin/academics',
  '/admin/finance/fees',
  '/admin/rosters',
  '/admin/settings',
  '/family/settings',
  '/family/academics',
  '/teach/host',
  '/teach/studio',
  '/messages',
  '/learn/schools',
  '/learn/apply',
  '/network',
  '/network/learning',
  '/network/teaching',
  '/network/school',
  '/command/overview',
  '/command/finance/invoices',
  '/command/finance/expenses',
  '/command/finance/payroll',
  '/command/finance/contracts',
  '/command/finance/receivables',
  '/command/finance/revenue-recognition',
  '/command/finance/accounting',
  '/command/finance/reports',
  '/command/finance/profitability',
  '/command/finance/forecast',
  '/command/finance/revenue',
  '/command/finance/tax',
  '/command/finance/settlements',
  '/command/finance/integrations',
  '/command/finance/subscriptions',
  '/command/finance/transactions',
  '/command/finance/teacher-payables',
  '/command/finance/payouts',
  '/command/institutions',
  '/command/curricula',
  '/command/alignment',
  '/command/trust-queue',
  '/command/trust',
  '/command/ops',
  '/command/security',
  '/command/security/audit-logs',
  '/command/security/support',
  '/command/security/data-requests',
  '/command/communications',
  '/command/communications/announcements',
  '/command/communications/broadcasts',
];

/** Pages under these are live designs too (one per school, say). */
const LIVE_DESIGN_PREFIXES: readonly string[] = ['/network/schools/', '/network/questions/'];

export function isLiveDesign(path: string, portal?: string): boolean {
  if ((portal === 'parent' || portal === 'school' || portal === 'command') && path === '/') return true;
  return LIVE_DESIGN_PATHS.includes(path) || LIVE_DESIGN_PREFIXES.some((p) => path.startsWith(p) && path.length > p.length);
}
