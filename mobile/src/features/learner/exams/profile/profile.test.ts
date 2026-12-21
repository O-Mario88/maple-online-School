import { examRegistration } from '@/mock/exam-registration';

import { adaptProfile, type ProfileInput } from './profile';

const sample = (slug = 'lakeview'): ProfileInput => examRegistration.profiles[slug];

describe('a school profile (mockup 04)', () => {
  it('names the verified centre, where candidates sit and where the school is', () => {
    const page = adaptProfile(sample());
    expect(page.title).toBe('Lakeview International School – School Profile');
    expect(page.verified).toBe(true);
    expect(page.facts.map((f) => [f.label, f.value])).toEqual([
      ['UNEB Centre No.', 'U0421'],
      ['Sitting Centre', 'Lakeview International School, Assembly Hall'],
      ['Location', 'Kampala, Uganda'],
    ]);
    expect(page.ticks).toEqual(['Day & Boarding', 'O’ & A’ Level', 'CBC Implemented', 'UNEB Centre (U0421)']);
  });

  it('shows how people grew since last year', () => {
    const [students, teachers, resources] = adaptProfile(sample()).stats;
    expect(students).toMatchObject({ label: 'Students', value: '1,240', change: { text: '+6.8%', direction: 'up' } });
    expect(teachers).toMatchObject({ value: '87', change: { text: '+4.8%' } });
    expect(resources).toMatchObject({ value: '3,612', note: 'Books • Devices • Lab • Library' });
  });

  it('lists the files the school shares, with what they are', () => {
    const { files } = adaptProfile(sample());
    expect(files).toHaveLength(4);
    expect(files[0]).toMatchObject({ title: 'School Prospectus', name: 'Lakeview prospectus 2027.pdf' });
    expect(files[0].note).toMatch(/^PDF • .*KB$/);
    expect(files[2].note).toMatch(/^ZIP/);
  });

  it('works each grade out as a share of the year’s candidates', () => {
    const { results } = adaptProfile(sample());
    expect(results?.title).toBe('National Results (UNEB)');
    expect(results?.series.map((x) => x.label)).toEqual(['Distinction (1–2)', 'Credit (3–6)', 'Pass (7–8)']);
    expect(results?.years[0]).toEqual({ year: 2021, shares: [21, 46, 19] });
    expect(results?.rows.at(-1)).toEqual(['2025', '476', '36% (171)', '51% (243)', '11% (52)']);
  });

  it('keeps to the pass rate for a school that sent no grades', () => {
    const bare = sample();
    const years = bare.results!.years.map((y) => ({ ...y, candidates: null, distinctions: null, credits: null, passes: null }));
    const { results } = adaptProfile({ ...bare, results: { exam: 'UCE', years } });
    expect(results?.series.map((x) => x.label)).toEqual(['Pass rate']);
    expect(results?.years.at(-1)).toEqual({ year: 2025, shares: [98] });
    expect(results?.rows[0]).toEqual(['2021', '86%']);
  });

  it('says a year without its grades has none, beside years that have them', () => {
    const p = sample();
    const years = p.results!.years.map((y, i) => (i === 0 ? { ...y, candidates: null, distinctions: null, credits: null, passes: null } : y));
    const { results } = adaptProfile({ ...p, results: { exam: 'UCE', years } });
    expect(results?.years.map((y) => y.year)).toEqual([2022, 2023, 2024, 2025]);
    expect(results?.rows[0]).toEqual(['2021', '–', '–', '–', '–']);
  });

  it('invents nothing for a school that recorded nothing', () => {
    const page = adaptProfile({
      ...sample(), tagline: '', cover: null, crest: null, learners: null, teachers: null, learning_resources: null, exam_centre: null, results: null,
      projects: [], sports: [], sports_photo: null, clubs: [], campus: [], fees: { year: null, lines: [], includes: '', verified: false },
    });
    expect(page.verified).toBe(false);
    expect(page.results).toBeUndefined();
    expect(page.stats.map((x) => x.value)).toEqual(['Not recorded', 'Not recorded', 'Not recorded']);
    expect(page.facts.map((f) => f.label)).toEqual(['Location']);
    expect(page.ticks).toEqual(['Day & Boarding', 'O’ & A’ Level']);
    expect(page.fees).toEqual({ period: '', lines: [], includes: '', verified: false });
  });

  it('gives the year’s fees as the school wrote them', () => {
    const { fees } = adaptProfile(sample());
    expect(fees.period).toBe('Academic Year 2027');
    expect(fees.lines[0]).toEqual({ label: 'Boarding (S.1 – S.4)', amount: 'UGX 7,200,000' });
  });
});
