import { isLiveDesign } from './live-designs';

describe('isLiveDesign', () => {
  it('is true for designed pages that run on real data, so the shell lets them draw their own frame', () => {
    expect(isLiveDesign('/admin/academics')).toBe(true);
  });

  it('includes the School Network, which runs on the API’s listed schools', () => {
    expect(isLiveDesign('/learn/schools')).toBe(true);
  });

  it('includes the school application form, which sends to the API', () => {
    expect(isLiveDesign('/learn/apply')).toBe(true);
  });

  it('includes Fees & Finance, which runs on the finance API', () => {
    expect(isLiveDesign('/admin/finance/fees')).toBe(true);
  });

  it("includes every School Network page, each school's profile among them", () => {
    for (const path of ['/network', '/network/learning', '/network/teaching', '/network/school', '/network/schools/riverside-secondary']) expect(isLiveDesign(path)).toBe(true);
    expect(isLiveDesign('/network/schools/')).toBe(false);
  });

  it('includes every School Admin page and School Admin home', () => {
    const adminPaths = [
      '/admin/academics',
      '/admin/admissions',
      '/admin/attendance',
      '/admin/finance/accounting',
      '/admin/finance/chart-of-accounts',
      '/admin/finance/fees',
      '/admin/finance/journal-entries',
      '/admin/finance/ledger',
      '/admin/growth',
      '/admin/library',
      '/admin/onboarding',
      '/admin/report-cards',
      '/admin/rosters',
      '/admin/scan',
      '/admin/school-profile',
      '/admin/settings',
      '/admin/subscription',
      '/admin/timetable',
    ];
    for (const path of adminPaths) expect(isLiveDesign(path)).toBe(true);
    expect(isLiveDesign('/', 'school')).toBe(true);
    for (const path of ['/teach/attendance', '/teach/course-editor', '/teach/host', '/teach/library', '/teach/studio', '/teach/verification']) {
      expect(isLiveDesign(path)).toBe(true);
    }
  });

  it('includes every Maple Command page and Command home', () => {
    expect(isLiveDesign('/', 'command')).toBe(true);
    expect(isLiveDesign('/command/alignment')).toBe(true);
    expect(isLiveDesign('/command/finance/settlements')).toBe(true);
    expect(isLiveDesign('/command/finance/integrations')).toBe(true);
  });

  it('is false for pages still on the plain layout', () => {
    expect(isLiveDesign('/fees')).toBe(false);
  });
});
