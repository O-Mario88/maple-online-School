import type { components } from '@/lib/api/schema';
import { admissionsHub, schoolGrowth } from '@/mock/school-admin';

import { admissionsCsv, admissionsDesign, termLabel } from './admissions-design';
import { termShort } from './term-names';

type Page = components['schemas']['AdmissionsPage'];

const nb = (now: number, before: number) => ({ now, before });

const PAGE: Page = {
  school: 1,
  viewer: 'Dr. James Mukasa',
  terms: [
    { id: 1, name: 'Term 3 2026', active: true },
    { id: 7, name: 'Term 2 2026', active: false },
  ],
  term: 1,
  kpis: { inquiries: nb(320, 229), started: nb(2048, 1484), submitted: nb(1240, 775), accepted: nb(1086, 754), enrolled: nb(1038, 731) },
  stage_totals: { New: 320, 'Contact Authorized': 298, Contacted: 246, Interested: 198, Applied: 1240, Enrolled: 1038 },
  funnel: [
    { key: 'impressions', count: 28340 },
    { key: 'visits', count: 12480 },
    { key: 'admissions_visits', count: 5320 },
    { key: 'started', count: 2048 },
    { key: 'submitted', count: 1240 },
    { key: 'enrolled', count: 1038 },
  ],
  unique_visitors: nb(12360, 12825),
  applications: [
    { id: 41, reference: 'AD-00041', name: 'Amara Okot', applying_for: 'Senior Two (S.2)', date: '2026-11-04', status: 'submitted' },
    { id: 42, reference: 'AD-00042', name: 'Ben Ouma', applying_for: 'Senior Five (S.5)', date: '2026-11-02', status: 'admitted' },
  ],
  inquiries: [
    { id: 4, ref: 'INQ-26401', name: 'Nalongo M.', level: 'S.1 (O-Level)', program: 'O-Level', date: '2026-11-03', stage: 'New', consent: null, contact: {} },
    {
      id: 5,
      ref: 'INQ-26405',
      name: 'Akello R.',
      level: 'S.5 (A-Level)',
      program: 'A-Level',
      date: '2026-11-03',
      stage: 'Contact Authorized',
      consent: { purpose: 'Admissions follow-up for the next intake', channels: ['email'], status: 'granted', at: '2026-10-28T10:00:00Z' },
      contact: { email: 'akello.family@example.com' },
    },
  ],
  campaigns: [{ id: 3, title: 'Term 1, 2027 Admissions', sub: 'O-Level | A-Level | STEM', status: 'Active', views: 12340, interested: 1486, applications: 830, photo: '/api/v1/site/assets/admissions/adm-campaign-1.png' }],
};

describe('admissionsDesign', () => {
  const d = admissionsDesign(PAGE, 'http://api.test');

  test('keeps the design’s tabs, KPI labels, icons and funnel labels', () => {
    expect(d.hub.tabs).toEqual(admissionsHub.tabs);
    expect(d.hub.tabIcons).toEqual(admissionsHub.tabIcons);
    expect(d.hub.kpis.map(({ key, label, icon, tone }) => ({ key, label, icon, tone }))).toEqual(admissionsHub.kpis.map(({ key, label, icon, tone }) => ({ key, label, icon, tone })));
    expect(d.growth.funnel.map(({ key, label }) => ({ key, label }))).toEqual(schoolGrowth.funnel.map(({ key, label }) => ({ key, label })));
  });

  test('lists the School Network’s applications with their own reference and where each stands', () => {
    expect(d.hub.applications?.map((a) => [a.ref, a.name, a.level, a.application])).toEqual([
      ['AD-00041', 'Amara Okot', 'Senior Two (S.2)', { id: 41, status: 'Submitted' }],
      ['AD-00042', 'Ben Ouma', 'Senior Five (S.5)', { id: 42, status: 'Place offered' }],
    ]);
    expect(d.hub.inquiries.some((i) => i.application)).toBe(false);
  });

  test('draws the API’s figures, this term against the last', () => {
    expect(d.hub.kpis.map((k) => [k.now, k.before])).toEqual(admissionsHub.kpis.map((k) => [k.now, k.before]));
    expect(d.hub.stageTotals).toEqual(admissionsHub.stageTotals);
    expect(d.growth.funnel.map((f) => f.count)).toEqual(schoolGrowth.funnel.map((f) => f.count));
    expect(d.growth.uniqueVisitors).toBe(12360);
    expect(d.hub.conversionBefore).toBe(admissionsHub.conversionBefore);
  });

  test('names the terms as the design does and opens on the API’s term', () => {
    expect(d.hub.terms).toEqual(['Term 3, 2026', 'Term 2, 2026']);
    expect(d.term).toBe('Term 3, 2026');
    expect(d.termIds).toEqual({ 'Term 3, 2026': 1, 'Term 2, 2026': 7 });
    expect(termLabel('This term')).toBe('This term');
    // Beside the Academic Year picker the design names the term alone.
    expect([termShort('Term 3 2026'), termShort('Term 1, 2026'), termShort('This term')]).toEqual(['Term 3', 'Term 1', 'This term']);
  });

  test('gives each inquiry the school’s consent so only authorised details show', () => {
    const [nalongo, akello] = d.hub.inquiries;
    expect(nalongo).toMatchObject({ id: 4, ref: 'INQ-26401', consent: null, school: '1' });
    expect(akello.consent).toEqual({ school: '1', purpose: 'Admissions follow-up for the next intake', channels: ['email'], status: 'granted', at: '2026-10-28T10:00:00Z' });
    expect(d.hub.viewer).toEqual({ school: '1', role: 'admin', name: 'Dr. James Mukasa' });
  });

  test('shows a campaign’s photo from the API, and none when it has none', () => {
    expect(d.hub.campaigns[0]).toMatchObject({ id: '3', title: 'Term 1, 2027 Admissions', photo: { uri: 'http://api.test/api/v1/site/assets/admissions/adm-campaign-1.png' } });
    const bare = admissionsDesign({ ...PAGE, campaigns: [{ ...PAGE.campaigns[0], photo: null }] }, 'http://api.test');
    expect(bare.hub.campaigns[0].photo).toBeNull();
  });

  test('a school with no visitors last term shows no conversion for it', () => {
    expect(admissionsDesign({ ...PAGE, unique_visitors: nb(0, 0) }, '').hub.conversionBefore).toBe(0);
  });
});

describe('admissionsCsv', () => {
  test('writes the exported inquiries with blank contact details where none were authorised', () => {
    const csv = admissionsCsv([
      { ref: 'INQ-26401', name: 'Nalongo M.', level: 'S.1 (O-Level)', program: 'O-Level', date: '2026-11-03', stage: 'New', phone: '', email: '' },
      { ref: 'INQ-26405', name: 'Akello R.', level: 'S.5, A-Level', program: 'A-Level', date: '2026-11-03', stage: 'Contact Authorized', phone: '', email: 'akello.family@example.com' },
    ]);
    expect(csv.trimEnd().split('\n')).toEqual([
      'Reference,Name,Level,Program,Inquiry Date,Stage,Phone,Email',
      'INQ-26401,Nalongo M.,S.1 (O-Level),O-Level,2026-11-03,New,,',
      'INQ-26405,Akello R.,"S.5, A-Level",A-Level,2026-11-03,Contact Authorized,,akello.family@example.com',
    ]);
  });
});
