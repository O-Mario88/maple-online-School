import { examRegistration } from '@/mock/exam-registration';

import { adaptCompare, comparedIds, type CompareInput } from './compare';

const sample = examRegistration.compare;
const page = adaptCompare(sample);
const cell = (key: string, school = 0, from = page) => from.rows.find((r) => r.key === key)?.cells[school];

describe('Compare Schools', () => {
  it('puts the schools side by side in the order asked, all verified centres', () => {
    expect(page.schools.map((x) => x.name)).toEqual(['Lakeview International School', 'Greenhill Academy', 'Kigezi Hills College']);
    expect(page.summary).toBe('3 schools • UNEB centres');
    expect(page.allVerified).toBe(true);
    expect(page.rows.map((r) => r.label)).toEqual(['UNEB Centre Number', 'Exam Sitting Venue(s)', 'Distance from Kampala', 'Availability (UCE 2027)', 'Fees (per term)', 'Academic Performance Trend', 'CBC Projects (examples)', 'Teachers', 'Sports']);
  });

  it('says each fact from the records', () => {
    expect(cell('number')).toMatchObject({ main: 'U0421' });
    expect(cell('venues')).toMatchObject({ main: 'Lakeview International School, Assembly Hall (U0421); Lakeview Annex, Main Hall (U0422)' });
    expect(cell('distance')).toMatchObject({ main: 'In Kampala' });
    expect(cell('distance', 1)).toMatchObject({ main: '70 km', sub: '(in a straight line)' });
    expect(cell('availability')).toMatchObject({ main: 'Places available', sub: '1,190 of 1,200 (99% available)', tone: 'good' });
    expect(cell('fees')).toMatchObject({ main: 'UGX 1,800,000 – 2,600,000', sub: '(UGX 5,400,000 – 7,800,000 per year)' });
    expect(cell('teachers')).toMatchObject({ main: '87 teachers', sub: '(Student–teacher ratio 14:1)' });
    expect(cell('sports')).toMatchObject({ main: 'Football, Netball, Athletics, Rugby, Basketball' });
    expect(cell('trend')?.trend).toMatchObject({ change: '+12 pp', since: '(vs 2021)', years: [2021, 2022, 2023, 2024, 2025] });
  });

  it('says plainly what a school has not recorded, and that it does not take external candidates', () => {
    const [first, ...others] = sample.schools;
    const input: CompareInput = {
      ...sample,
      near: '',
      application: null,
      centres: sample.centres.slice(1),
      schools: [{ ...first, fees: { min_ugx: null, max_ugx: null }, teachers: null, sports: [], projects: [], distance_km: null, exam_centre: { verified: false, exams: [], number: '' } }, ...others],
    };
    const bare = adaptCompare(input);
    expect(bare.allVerified).toBe(false);
    expect(cell('number', 0, bare)?.main).toBe('Not recorded yet');
    expect(cell('availability', 0, bare)?.main).toBe('Not taking external candidates');
    expect(cell('fees', 0, bare)?.main).toBe('On request');
    expect(cell('distance', 0, bare)?.main).toBe('Choose your district');
    expect(cell('trend', 0, bare)).toEqual({ main: 'No verified results yet' });
    expect(bare.schools[0].problem).toMatch(/isn’t taking external candidates for UCE 2027/);
    expect(bare.schools[1].problem).toBe('');
  });

  it('holds selecting back while the learner has an application for the sitting', () => {
    expect(page.schools.every((x) => x.problem.startsWith('You already have an application'))).toBe(true);
  });

  it('says a centre that has set no limit has places', () => {
    const [c, ...rest] = sample.centres;
    const page = adaptCompare({ ...sample, centres: [{ ...c, capacity: null, places_left: null }, ...rest] });
    const cells = page.rows.find((r) => r.label.startsWith('Availability'))?.cells ?? [];
    expect(cells).toContainEqual({ main: 'Places available', sub: 'No limit set', tone: 'good' });
  });

  it('names one fee when the least and the most are the same, and a full or closed centre', () => {
    const [c] = sample.centres;
    const [x] = sample.schools;
    const input = (availability: 'full' | 'closed') => adaptCompare({ ...sample, application: null, centres: [{ ...c, availability, places_left: 0 }], schools: [{ ...x, fees: { min_ugx: 900_000, max_ugx: 900_000 } }] });
    expect(cell('fees', 0, input('full'))).toMatchObject({ main: 'UGX 900,000', sub: '(UGX 2,700,000 per year)' });
    expect(cell('availability', 0, input('full'))).toMatchObject({ main: 'No places left', tone: 'warn' });
    expect(cell('availability', 0, input('closed'))).toMatchObject({ main: 'Closed for this sitting', tone: 'bad' });
    expect(input('full').schools[0].problem).toMatch(/no places left/);
  });

  it('reads two to four different schools from the address', () => {
    expect(comparedIds('3,1,3,x,-2')).toEqual([3, 1]);
    expect(comparedIds('1,2,3,4,5')).toEqual([1, 2, 3, 4]);
    expect(comparedIds(undefined)).toEqual([]);
  });
});
