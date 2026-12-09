import type { components } from '@/lib/api/schema';
import { admissionsHub, schoolGrowth } from '@/mock/school-admin';

import { growthCsv, growthDesign } from './growth-design';

type Page = components['schemas']['GrowthPage'];

const nb = (now: number, before: number) => ({ now, before });

/** The API's answer for the design's school, as the local design database serves it. */
const PAGE: Page = {
  school: 2,
  terms: [
    { id: 2, name: 'Term 3 2026', active: true },
    { id: 7, name: 'Term 2 2026', active: false },
    { id: 8, name: 'Term 1 2026', active: false },
  ],
  term: 2,
  kpis: { views: nb(12480, 9455), impressions: nb(28340, 20099), clicks: nb(4620, 3397), likes: nb(1264, 988), saves: nb(2087, 1557), comments: nb(328, 276) },
  funnel: [
    { key: 'impressions', count: 28340 },
    { key: 'visits', count: 12480 },
    { key: 'admissions_visits', count: 5320 },
    { key: 'started', count: 2048 },
    { key: 'submitted', count: 1240 },
    { key: 'enrolled', count: 1038 },
  ],
  unique_visitors: nb(12360, 12825),
  trend: [
    { month: '2026-06', views: 3400, applications: 520 },
    { month: '2026-07', views: 5100, applications: 760 },
    { month: '2026-08', views: 5500, applications: 800 },
    { month: '2026-09', views: 5000, applications: 720 },
    { month: '2026-10', views: 7600, applications: 1020 },
    { month: '2026-11', views: 9400, applications: 1310 },
  ],
  reasons: [
    { label: 'Location (nearby)', icon: 'pin', count: 380 },
    { label: 'Academic performance', icon: 'trophy', count: 240 },
    { label: 'Programme interest (STEM)', icon: 'flask', count: 160 },
    { label: 'Curriculum (A-Level)', icon: 'layers', count: 120 },
    { label: 'School facilities', icon: 'building', count: 94 },
    { label: 'Other', icon: '', count: 6 },
  ],
  sections: schoolGrowth.sections.map((s) => ({ ...s })),
  insights: schoolGrowth.insights.map((i) => ({ ...i })),
  campaigns: [{ id: 3, title: 'Open Day 2026', sub: 'Visit our campus', status: 'Active', views: 2400, interested: 320, applications: 96, photo: null }],
  min_cohort: 10,
};

describe('School Growth on the API', () => {
  it('draws the design’s figures from the API’s answer', () => {
    const d = growthDesign(PAGE, 'http://api.test');
    const g = d.growth;
    expect(g.terms).toEqual(schoolGrowth.terms);
    expect(g.tabs).toEqual(schoolGrowth.tabs);
    expect(g.tabIcons).toEqual(schoolGrowth.tabIcons);
    expect(g.kpis).toEqual(schoolGrowth.kpis);
    expect(g.funnel).toEqual(schoolGrowth.funnel);
    expect(g.uniqueVisitors).toBe(schoolGrowth.uniqueVisitors);
    expect(g.trend).toEqual(schoolGrowth.trend);
    expect(g.sections).toEqual(schoolGrowth.sections);
    expect(g.insights).toEqual(schoolGrowth.insights);
    expect(d.term).toBe('Term 3, 2026');
    expect(d.termIds['Term 2, 2026']).toBe(7);
  });

  it('keeps the reasons the API merged, with Other drawn as the design draws it', () => {
    const r = growthDesign(PAGE, 'http://api.test').growth.reasons;
    expect(r.map((x) => x.label)).toEqual(['Location (nearby)', 'Academic performance', 'Programme interest (STEM)', 'Curriculum (A-Level)', 'School facilities', 'Other']);
    expect(r[0].icon).toBe('pin');
    expect(r[5]).toEqual({ label: 'Other', icon: 'more', count: 6 });
  });

  it('gives the campaigns in the shape Admissions draws them', () => {
    const c = growthDesign(PAGE, 'http://api.test').campaigns;
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ id: '3', title: 'Open Day 2026', views: 2400, applications: 96 });
    expect(Object.keys(c[0]).sort()).toEqual(Object.keys(admissionsHub.campaigns[0]).sort());
  });

  it('exports the term’s totals and nothing about any visitor', () => {
    const text = growthCsv(growthDesign(PAGE, 'http://api.test'));
    expect(text).toContain('Term,"Term 3, 2026"');
    expect(text).toContain('Profile Views,12480,9455');
    expect(text).toContain('Confirmed Enrolments,1038');
    expect(text).toContain('Location (nearby),380');
    expect(text).toContain('2026-11,9400,1310');
    expect(text).not.toMatch(/@|\+256/);
  });
});
