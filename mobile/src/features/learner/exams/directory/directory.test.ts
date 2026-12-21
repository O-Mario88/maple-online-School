import { examRegistration } from '@/mock/exam-registration';

import { adaptDirectory, type DirectoryInput } from './directory';

const sample = examRegistration.directory;
const lakeview = sample.centres.find((c) => c.slug === 'lakeview')!;
const bare = (over: Partial<DirectoryInput['centres'][number]>): DirectoryInput => ({ year: null, centres: [{ ...lakeview, ...over }] });

describe('the International Exam Centre Directory (mockup 02)', () => {
  it('names the year and the countries with their boards', () => {
    const page = adaptDirectory(sample);
    expect(page.title).toBe('National Exam Registration 2027');
    expect(page.intro).toBe('Maple Online School registration of candidates for official national examinations across Uganda (UNEB), Kenya (KNEC) and Tanzania (NECTA).');
  });

  it('gives each centre its country, number, registration school and sitting centre', () => {
    const page = adaptDirectory(sample);
    const kenya = page.centres.find((c) => c.country === 'Kenya');
    expect(kenya).toMatchObject({ heading: 'Kenya – KNEC', numberLabel: 'KNEC Centre Code', number: '12345678', sittingTitle: 'Exam Sitting Centre (KNEC)' });
    expect(kenya?.registration).toEqual([
      ['School Name', 'Savanna Heights School'],
      ['School Type', 'Registration (Candidates’ Entry)'],
      ['Location', 'Nairobi, Kenya'],
    ]);
    expect(kenya?.sitting).toEqual([
      ['Centre Name', 'Savanna Heights School'],
      ['Hall', 'Examination Hall B'],
      ['Centre Code', '12345678'],
    ]);
    expect(page.centres.map((c) => c.country)).toEqual(['Uganda', 'Uganda', 'Uganda', 'Kenya', 'Tanzania']);
    expect(page.centres.find((c) => c.slug === 'lakeview')).toMatchObject({ heading: 'Uganda – UNEB', numberLabel: 'UNEB Centre Number', number: 'U0421' });
  });

  it('says what is not recorded instead of guessing it', () => {
    const page = adaptDirectory(bare({ centre_number: '', venue: null, country: '', photo: null }));
    expect(page.title).toBe('National Exam Registration');
    expect(page.centres[0]).toMatchObject({ heading: 'UNEB', number: '', photo: undefined });
    expect(page.centres[0].sitting).toEqual([
      ['Centre Name', 'Not recorded yet'],
      ['Hall', 'Not recorded yet'],
      ['Centre Code', 'Not recorded yet'],
    ]);
    expect(page.centres[0].registration[2]).toEqual(['Location', 'Kampala']);
  });

  it('keeps the introduction true with one country and with none', () => {
    expect(adaptDirectory(bare({})).intro).toContain('examinations in Uganda (UNEB).');
    expect(adaptDirectory({ year: null, centres: [] }).intro).toBe('Maple Online School registration of candidates for official national examinations.');
  });
});
