import { recruitment } from '@/mock/recruitment';

import { adaptRecruitment, changeOf, enrolmentNote, inviteNote, PAGE_SIZE, type RecruitmentInput } from './recruitment';

const { page: sample } = recruitment;
const page = (over: Partial<RecruitmentInput> = {}) => adaptRecruitment({ ...sample, ...over });

describe('recruitment and transitions', () => {
  it('draws the figures beside what they were', () => {
    expect(page().kpis.map((k) => [k.title, k.value, k.change?.text, k.change?.vs])).toEqual([
      ['External candidates', '248', '+14%', 'vs. last month'],
      ['Active enrolments', '1,240', '+3%', 'vs. last month'],
      ['Conversion rate', '8.1%', '+1.2 pp', 'vs. last month'],
      ['Independent → Institutional', '37', '+23%', 'vs. prior 12 months'],
      ['Admissions this month', '32', '+23%', 'vs. last month'],
    ]);
  });

  it('says a fall is a fall, and compares nothing with nothing', () => {
    expect(changeOf(8, 10)).toEqual({ text: '−20%', way: 'down' });
    expect(changeOf(10, 10)).toEqual({ text: 'No change', way: 'level' });
    expect(changeOf(3, 0)).toBeNull();
  });

  it('gives each stage its share of discovery, which agrees with the conversion rate', () => {
    expect(page().funnel.map((f) => [f.label, f.count])).toEqual([
      ['Discovery', '872 (100%)'],
      ['Engaged', '546 (62.6%)'],
      ['Applied', '187 (21.4%)'],
      ['Admitted', '71 (8.1%)'],
    ]);
  });

  it('hides small groups of visitors instead of showing them as none', () => {
    const quiet = page({
      kpis: { ...sample.kpis, conversion_rate: null, conversion_rate_before: null },
      funnel: { days: 30, discovery: null, engaged: null, applied: 2, admitted: 1 },
      trend: sample.trend.map((t) => ({ ...t, discovery: null })),
    });
    expect(quiet.funnel.map((f) => f.count)).toEqual(['Under 5', 'Under 5', '2', '1']);
    expect(quiet.kpis[2]).toMatchObject({ value: '–', change: null });
    expect(quiet.trend.empty).toBe(true);
  });

  it('ends the trend on this month, with its change on the month before', () => {
    const { labels, last, max } = page().trend;
    expect([labels[0], labels[11], last, max]).toEqual(['Jan', 'Dec', { label: 'Dec', value: '872', change: { text: '+14%', way: 'up' } }, 1000]);
  });

  it('lists the learners by their latest step, with what can be done for each', () => {
    const rows = page().prospects.slice(0, PAGE_SIZE);
    expect(rows.map((r) => [r.name, r.context, r.interest, r.status.label, r.last, r.action])).toEqual([
      ['Esther Nabirye', 'Independent learner', 'S.2 (O-Level)', 'Discovery', 'Today', 'invite'],
      ['Collins Wanyama', 'Independent (overseas)', 'S.4 (O-Level)', 'Ready to apply', 'Yesterday', 'invite'],
      ['Lydia Atim', 'Independent learner', 'Senior Secondary (S.1)', 'Applied', '3 days ago', 'review'],
      ['Mark Ssebunya', 'Returning to school', 'S.1 (O-Level)', 'Discovery', '4 days ago', 'invite'],
      ['Fahad Ssali', 'Independent learner', 'UCE 2027', 'Engaged', '6 days ago', 'invite'],
      ['Doreen Apio', 'Independent learner', 'UCE 2027', 'Engaged', '6 days ago', 'invite'],
    ]);
  });

  it('shows who was invited, and what an applicant agreed to share', () => {
    const [first, ...rest] = sample.prospective;
    const rows = page({ prospective: [{ ...first, invited_at: '2026-12-20T09:00:00Z' }, ...rest] }).prospects;
    expect(rows[0]).toMatchObject({ action: 'invited', invited: 'Invited 20 Dec 2026' });
    expect(rows[2].details.map((d) => d.label)).toEqual(expect.arrayContaining(['Applying for', 'Parent or guardian', 'Phone', 'PLE aggregate']));
    expect(rows[0].details).toEqual([]);
  });

  it('lets the school open each file the applicant attached (D-22)', () => {
    const docs = page().prospects[2].details.find((d) => d.label === 'Documents');
    const shared = sample.prospective[2].shared;
    expect(docs?.files).toEqual(shared?.documents.map((d) => ({ key: d.id, name: d.file })));
  });

  it('lists the offers waiting for the school, and the year’s transitions', () => {
    const { admitted, transition } = page();
    expect(admitted.map((a) => [a.name, a.group, a.offered])).toEqual([['Hope Nansamba', 'Senior Five (S.5)', '17 Dec 2026']]);
    expect(transition).toMatchObject({ count: '37', track: 'On track', line: '+7 transitions vs. previous year (30 → 37)' });
    const fewer = page({ kpis: { ...sample.kpis, independent_transitions_12m: 25 } }).transition;
    expect(fewer).toMatchObject({ track: 'Behind last year', line: '−5 transitions vs. previous year (30 → 25)' });
  });

  it('says what an invitation and an enrolment do before they happen', () => {
    expect(inviteNote(['Esther Nabirye'], 'Lakeview')).toContain('Maple tells Esther Nabirye and their family');
    expect(inviteNote(['Esther Nabirye', 'Fahad Ssali'], 'Lakeview')).toContain('Maple tells these 2 learners and their families');
    expect(enrolmentNote(['Hope Nansamba'], 'Lakeview')).toContain('Hope Nansamba becomes a learner of Lakeview');
  });
});
