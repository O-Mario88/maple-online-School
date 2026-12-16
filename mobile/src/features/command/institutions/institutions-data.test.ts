/**
 * The institutions page from the Go API, drawn as the design's Institutions & School Onboarding Pipeline: the schools
 * as the design's rows, numbered, with renewals and last activity as the sample writes them, the tiles' change from
 * last month, the growth trend's months, this quarter's funnel, the regions and the CSV export.
 */
import { Maple } from '@/constants/maple';

import { institutionsCsv, institutionsDesign } from './institutions-data';
import { INSTITUTIONS_API } from './institutions-sample';

describe('the institutions page as the design draws it', () => {
  const i = institutionsDesign(INSTITUTIONS_API);

  it('lists the schools as the design’s rows, numbered in the API’s order', () => {
    expect(i.schools[0]).toEqual({
      n: 1, id: 'sc-1', name: 'Green Valley Academy', city: 'Kampala, Uganda', flag: 'UG', teachers: 8, students: 420, stage: 'Active Tenant',
      plan: 'Pro Plan', renewal: 'Jan 2027', owner: 'Alice K.', last: 'Nov 26, 2026', color: Maple.successText,
    });
    expect(i.schools[1]).toMatchObject({ n: 2, id: 'sc-10', plan: '', owner: '—', last: 'Nov 21, 2026' });
    expect(i.schools[1].renewal).toBeUndefined();
    // Something done today reads as the design writes it after a move.
    expect(i.schools[2].last).toBe('Today');
  });

  it('shows a tenant school with no town by its country', () => {
    expect(i.schools[3]).toMatchObject({ n: 4, id: 'tn-14', city: 'Uganda', stage: 'Active Tenant' });
  });

  it('writes each tile’s change from last month as the sample does', () => {
    expect(Object.entries(i.kpiExtras).map(([label, k]) => [label, k.delta, Boolean(k.down), k.caption])).toEqual([
      ['Total Registered Schools', '24%', false, 'from last month'],
      ['Active Tenants', '22%', false, 'with active subscription'],
      ['Bottom-Up Opportunities', '35%', false, '≥ 3 active teachers'],
      ['Enterprise Contracts', '15%', false, 'negotiation / signed'],
      ['Onboarding (In Progress)', '18%', false, 'schools in pipeline'],
    ]);
    expect(i.quota).toBe(1200);
    const fell = institutionsDesign({ ...INSTITUTIONS_API, changes: { ...INSTITUTIONS_API.changes, schools: -3 } });
    expect(fell.kpiExtras['Total Registered Schools']).toMatchObject({ delta: '3%', down: true });
  });

  it('names the trend’s months and keeps the series', () => {
    expect(i.growth.months).toEqual(['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    expect(i.growth.total.at(-1)).toBe(1380);
    expect(i.growth.bottomUp[0]).toBe(60);
    expect(i.growth.windows).toEqual(['Last 12 Months', 'Last 6 Months']);
  });

  it('draws this quarter’s funnel and the regions with their growth', () => {
    expect(i.funnel.map((f) => [f.label, f.value])).toEqual([
      ['Bottom-Up Qualified', 356], ['Contacted', 242], ['In Negotiation', 128], ['Contract Signed', 64], ['Onboarding', 52], ['Active Tenant', 46],
    ]);
    expect(i.byRegion).toEqual([
      { country: 'Uganda', code: 'UG', schools: 98, growth: '+42%' },
      { country: 'South Africa', code: 'ZA', schools: 18, growth: '+22%' },
      { country: 'Other', code: 'XX', schools: 20, growth: '+19%' },
    ]);
  });

  it('exports the schools listed as CSV, quoting what needs it', () => {
    expect(institutionsCsv(i.schools.slice(0, 2)).split('\n')).toEqual([
      'Reference,School,Location,Teachers,Students,Stage,Plan,Renewal,Owner,Last activity',
      'sc-1,Green Valley Academy,"Kampala, Uganda",8,420,Active Tenant,Pro Plan,Jan 2027,Alice K.,"Nov 26, 2026"',
      'sc-10,Light of Hope School,"Dar es Salaam, Tanzania",1,60,Registered,,,—,"Nov 21, 2026"',
    ]);
  });
});
