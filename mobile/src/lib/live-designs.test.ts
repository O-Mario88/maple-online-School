import { isLiveDesign } from './live-designs';
import { PARENT_REF_PATHS } from './portal-frame';

const COMMAND_DESIGNED = [
  '/command/overview',
  '/command/school-approvals',
  '/command/growth',
  '/command/engagement',
  '/command/retention',
  '/command/regions',
  '/command/ops',
  '/command/alignment',
  '/command/communications',
  '/command/communications/announcements',
  '/command/communications/broadcasts',
  '/command/security',
  '/command/security/audit-logs',
  '/command/security/data-requests',
  '/command/security/support',
  '/command/finance/accounting',
  '/command/finance/revenue-recognition',
  '/command/finance/forecast',
  '/command/finance/profitability',
  '/command/finance/receivables',
  '/command/finance/reports',
];

describe('isLiveDesign', () => {
  it("lets the parent's Messages and Settings draw only their designed parent frame", () => {
    expect(isLiveDesign('/messages', 'parent')).toBe(true);
    expect(isLiveDesign('/family/settings', 'parent')).toBe(true);
    expect(isLiveDesign('/messages', 'school')).toBe(false);
  });

  it.each(COMMAND_DESIGNED)('lets the Command page %s draw only its own designed frame', (path) => {
    expect(isLiveDesign(path)).toBe(true);
  });

  it('is true for designed pages that run on real data, so the shell lets them draw their own frame', () => {
    expect(isLiveDesign('/admin/academics')).toBe(true);
  });

  it('includes the School Network, which runs on the API’s listed schools', () => {
    expect(isLiveDesign('/learn/schools')).toBe(true);
  });

  it('includes the school application form, which sends to the API', () => {
    expect(isLiveDesign('/learn/apply')).toBe(true);
  });

  it('includes the Roster Manager, which imports through the roster API', () => {
    expect(isLiveDesign('/admin/rosters')).toBe(true);
    expect(isLiveDesign('/admin/admissions')).toBe(true);
    expect(isLiveDesign('/admin/growth')).toBe(true);
  });

  it('includes Attendance & QR Access, which draws the school day from the attendance API', () => {
    expect(isLiveDesign('/admin/attendance')).toBe(true);
    expect(isLiveDesign('/admin/scan')).toBe(true);
  });

  it('includes Fees & Finance, which runs on the finance API', () => {
    expect(isLiveDesign('/admin/finance/fees')).toBe(true);
  });

  it("includes every School Network page, each school's profile among them", () => {
    for (const path of ['/network', '/network/learning', '/network/teaching', '/network/school', '/network/schools/riverside-secondary']) expect(isLiveDesign(path)).toBe(true);
    expect(isLiveDesign('/network/schools/')).toBe(false);
  });

  it("includes the teacher's post-class register, for the latest class or a chosen one", () => {
    expect(isLiveDesign('/teach/attendance')).toBe(true);
    expect(isLiveDesign('/teach/attendance/12')).toBe(true);
    expect(isLiveDesign('/teach/attendance/')).toBe(false);
  });

  it("includes the teacher's storefront editor, which runs on the storefront API", () => {
    expect(isLiveDesign('/teach/storefront')).toBe(true);
  });

  it("includes the teacher's calendar and the schedule-a-session sheet it opens with", () => {
    expect(isLiveDesign('/teach/calendar')).toBe(true);
    expect(isLiveDesign('/teach/new-session')).toBe(true);
  });

  it("includes the teacher's earnings and payouts", () => {
    expect(isLiveDesign('/teach/earnings')).toBe(true);
  });

  it("includes the teacher's assignments board and its marking, for any assignment", () => {
    expect(isLiveDesign('/teach/assignments')).toBe(true);
    expect(isLiveDesign('/teach/grading')).toBe(true);
    expect(isLiveDesign('/teach/grading/12')).toBe(true);
  });

  it("includes the teacher's classes", () => {
    expect(isLiveDesign('/teach/class-spaces')).toBe(true);
  });

  it("includes the teacher's verification", () => {
    expect(isLiveDesign('/teach/verification')).toBe(true);
  });

  it("includes the teacher's Resource Library", () => {
    expect(isLiveDesign('/teach/library')).toBe(true);
    expect(isLiveDesign('/admin/school-profile')).toBe(true);
  });

  it("includes the school admin's Subscription & Billing", () => {
    expect(isLiveDesign('/admin/subscription')).toBe(true);
  });

  it("includes the school admin's Settings", () => {
    expect(isLiveDesign('/admin/settings')).toBe(true);
  });

  it("includes the school admin's Onboarding", () => {
    expect(isLiveDesign('/admin/onboarding')).toBe(true);
  });

  it("includes the school admin's Library", () => {
    expect(isLiveDesign('/admin/library')).toBe(true);
  });

  it("includes the school admin's Timetable", () => {
    expect(isLiveDesign('/admin/timetable')).toBe(true);
  });

  it("includes the school admin's Report Cards", () => {
    expect(isLiveDesign('/admin/report-cards')).toBe(true);
  });

  // Its design draws the parent's own top bar and sidebar on the API's parent and children, so the app's sidebar
  // left beside it squeezed the page until its tables wrapped a letter at a time (Edwin, 17 Dec 2026).
  it("includes the parent's Academics", () => {
    expect(isLiveDesign('/family/academics', 'parent')).toBe(true);
  });

  it("includes the parent's Fees & learning progress, for parents only", () => {
    expect(isLiveDesign('/fees', 'parent')).toBe(true);
    expect(isLiveDesign('/fees', 'learner')).toBe(false);
  });

  it('is false for pages still on the plain layout or still design-only', () => {
    expect(isLiveDesign('/fees')).toBe(false);
    expect(isLiveDesign('/admin/community')).toBe(false);
  });

  it('counts the school, parent and Command home pages as drawing their own frame, but not the learner or teacher home', () => {
    expect(isLiveDesign('/', 'school')).toBe(true);
    expect(isLiveDesign('/', 'parent')).toBe(true);
    expect(isLiveDesign('/', 'command')).toBe(true);
    expect(isLiveDesign('/', 'learner')).toBe(false);
    expect(isLiveDesign('/', 'teacher')).toBe(false);
    expect(isLiveDesign('/')).toBe(false);
  });

  it('covers all 33 Command/Finance routes, all 22 School Admin/Accounting routes, and every ParentDesk route so double sidebars cannot regress', () => {
    const allCommand = [
      '/command/overview', '/command/institutions', '/command/curricula', '/command/alignment', '/command/ops',
      '/command/trust', '/command/trust-queue', '/command/security', '/command/security/audit-logs',
      '/command/security/data-requests', '/command/security/support', '/command/communications',
      '/command/communications/announcements', '/command/communications/broadcasts',
      '/command/finance/revenue', '/command/finance/subscriptions', '/command/finance/transactions',
      '/command/finance/settlements', '/command/finance/receivables', '/command/finance/revenue-recognition',
      '/command/finance/contracts', '/command/finance/payouts', '/command/finance/teacher-payables',
      '/command/finance/invoices', '/command/finance/expenses', '/command/finance/payroll',
      '/command/finance/accounting', '/command/finance/treasury', '/command/finance/forecast', '/command/finance/reports',
      '/command/finance/profitability', '/command/finance/integrations', '/command/finance/tax',
    ];
    for (const p of allCommand) expect(isLiveDesign(p, 'command')).toBe(true);

    const allSchool = [
      '/admin/academics', '/admin/admissions', '/admin/attendance', '/admin/counselling', '/admin/exam-applications', '/admin/exam-visits', '/admin/growth', '/admin/lessons', '/admin/library',
      '/admin/onboarding', '/admin/recruitment', '/admin/report-cards', '/admin/rosters', '/admin/scan', '/admin/school-profile', '/admin/school-prospectus',
      '/admin/settings', '/admin/subscription', '/admin/timetable', '/admin/finance/fees',
      '/admin/finance/ledger', '/admin/finance/accounting', '/admin/finance/chart-of-accounts',
      '/admin/finance/journal-entries', '/admin/finance/expenses', '/admin/finance/vendors', '/admin/finance/payroll',
    ];
    for (const p of allSchool) expect(isLiveDesign(p, 'school')).toBe(true);

    for (const p of PARENT_REF_PATHS) expect(isLiveDesign(p, 'parent')).toBe(true);
  });
});
