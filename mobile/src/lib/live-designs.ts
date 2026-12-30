/**
 * Designed pages that also run in real builds, on real data. They draw their own frame
 * (top bar and sidebar), so the app shell leaves its own out, as it does in design builds.
 * Add a path here when its designed view is wired to the API.
 */
const LIVE_DESIGN_PATHS: readonly string[] = ['/admin/academics', '/admin/admissions', '/admin/attendance', '/admin/counselling', '/admin/exam-applications', '/admin/exam-visits', '/admin/lessons', '/admin/recruitment', '/admin/scan', '/admin/growth', '/admin/rosters', '/admin/finance/fees', '/admin/finance/accounting', '/admin/finance/chart-of-accounts', '/admin/finance/journal-entries', '/admin/finance/ledger', '/admin/finance/expenses', '/admin/finance/vendors', '/admin/finance/payroll', '/learn/schools', '/learn/apply', '/learn/exams', '/learn/exams/apply', '/learn/live-room', '/network', '/network/learning', '/network/teaching', '/network/school', '/command/finance/invoices', '/command/finance/expenses', '/command/finance/payroll', '/command/finance/contracts', '/command/finance/subscriptions', '/command/finance/transactions', '/command/finance/settlements', '/command/finance/revenue', '/command/finance/integrations', '/command/finance/tax', '/command/finance/teacher-payables', '/command/finance/payouts', '/command/finance/treasury', '/command/institutions', '/command/curricula', '/command/trust-queue', '/command/school-approvals', '/command/trust', '/command/overview', '/command/growth', '/command/engagement', '/command/retention', '/command/regions', '/command/ops', '/command/alignment', '/command/communications', '/command/communications/announcements', '/command/communications/broadcasts', '/command/security', '/command/security/audit-logs', '/command/security/data-requests', '/command/security/support', '/command/finance/accounting', '/command/finance/revenue-recognition', '/command/finance/forecast', '/command/finance/profitability', '/command/finance/receivables', '/command/finance/reports', '/teach/attendance', '/teach/storefront', '/teach/calendar', '/teach/new-session', '/teach/earnings', '/teach/assignments', '/teach/grading', '/teach/class-spaces', '/teach/verification', '/teach/library', '/teach/course-editor', '/teach/squads', '/teach/studio', '/teach/host', '/admin/school-profile', '/admin/school-prospectus', '/admin/subscription', '/admin/settings', '/admin/onboarding', '/admin/library', '/admin/timetable', '/admin/report-cards', '/family/academics'];

/** Pages under these are live designs too (one per school, say). */
const LIVE_DESIGN_PREFIXES: readonly string[] = ['/network/schools/', '/network/questions/', '/teach/attendance/', '/teach/grading/', '/teach/live-host/', '/learn/assignments/'];

/** Parent pages that draw the parent frame themselves on real data (lib/portal-frame PARENT_REF_PATHS). */
const PARENT_LIVE_PATHS: readonly string[] = ['/messages', '/family/settings', '/fees'];

/** School pages a teacher opens under their own header and menu, not the school's: Counselling, for a school's counsellors. */
const TEACHER_STAFF_PATHS: readonly string[] = ['/admin/counselling'];

export const inTeacherMenu = (portal: string | undefined, path: string): boolean => portal === 'teacher' && TEACHER_STAFF_PATHS.includes(path);

export function isLiveDesign(path: string, portal?: string): boolean {
  if (inTeacherMenu(portal, path)) return false;
  if (portal === 'parent' && PARENT_LIVE_PATHS.includes(path)) return true;
  // The school, parent and Command home pages draw their portal's designed frame in real builds too.
  if ((portal === 'parent' || portal === 'school' || portal === 'command') && path === '/') return true;
  return LIVE_DESIGN_PATHS.includes(path) || LIVE_DESIGN_PREFIXES.some((p) => path.startsWith(p) && path.length > p.length);
}
