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

  it('includes real-record School Admin pages and School Admin home', () => {
    for (const path of ['/admin/academics', '/admin/finance/fees', '/admin/rosters', '/admin/settings']) {
      expect(isLiveDesign(path)).toBe(true);
    }
    expect(isLiveDesign('/', 'school')).toBe(true);
    for (const path of ['/teach/host', '/teach/studio']) {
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
