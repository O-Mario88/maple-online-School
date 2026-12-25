import { adaptConfirmed, type ConfirmedInput } from './confirmed';

const TODAY = '2026-12-21';
const main = { id: 1, code: 'U0421', name: 'Lakeview International School', kind: 'main' as const, hall: 'Assembly Hall', address: 'Plot 18, Lakeview Road', capacity: 1200, lat: 0.3239, lng: 32.5796 };
const annex = { id: 2, code: 'U0422', name: 'Lakeview Annex', kind: 'annex' as const, hall: 'Main Hall', address: 'Plot 22, Annex Close', capacity: 1500, lat: 0.3221, lng: 32.5848 };
const sitting = { id: 2, code: 'U0422', name: 'Lakeview Annex', hall: 'Main Hall', address: 'Plot 22, Annex Close', capacity: 1500 };
const school = { slug: 'lakeview', name: 'Lakeview International School', levels: ['O-Level', 'A-Level'], facilities: ['Science laboratories', 'Library', 'Boarding houses', 'Sports fields'], deadline: '2027-01-15', photo: null };
const paper = (subject: string, name: string, sits_on: string, starts: string, ends: string, minutes: number) => ({ subject, name, sits_on, starts, ends, minutes });

const input = (over: Partial<ConfirmedInput['application']> = {}, more: Partial<ConfirmedInput> = {}): ConfirmedInput => ({
  application: {
    id: 27019,
    reference: 'EX-27019',
    learner_name: 'Martha Kisakye',
    school: 1,
    exam: 'UCE',
    year: 2027,
    sitting,
    requirement: { id: 1, version: 1, category: 'private', documents: [] },
    personal: { date_of_birth: '2009-03-14', gender: 'female' },
    subjects: ['ENG', 'PHY'],
    evidence: { kind: 'index_number', ref: 'UCE/27/88431', confirmed_at: '2026-12-10T11:26:00Z' },
    ...over,
  },
  centre: {
    centre: { school: 1, name: 'Lakeview International School', centre_number: 'U0421', capacity: 1200, places_left: 10, exam: 'UCE', exam_name: 'Uganda Certificate of Education', board: 'UNEB', board_name: 'Uganda National Examinations Board', country: 'Uganda', year: 2027 },
    venues: [main, annex],
  },
  papers: [paper('ENG', 'English', '2027-05-10', '09:00', '12:00', 180), paper('PHY', 'Physics', '2027-05-19', '14:00', '16:30', 150)],
  school,
  today: TODAY,
  ...more,
});

describe('Registration Confirmed (mockup 14)', () => {
  it('names the candidate with the number the board gave them', () => {
    expect(adaptConfirmed(input()).candidate).toEqual({
      name: 'Martha Kisakye',
      type: 'Private candidate',
      facts: [
        { icon: 'cap', label: 'Examination', value: 'UCE 2027' },
        { icon: 'pin', label: 'Country', value: 'Uganda' },
        { icon: 'idCard', label: 'Candidate No.', value: 'UCE/27/88431' },
        { icon: 'calendar', label: 'Date of Birth', value: '14 Mar 2009' },
        { icon: 'person', label: 'Gender', value: 'Female' },
      ],
    });
  });

  it('calls other evidence what it is, never a candidate number', () => {
    const page = adaptConfirmed(input({ evidence: { kind: 'registration_receipt', ref: 'RCT 5521', confirmed_at: null }, personal: {} }));
    expect(page.candidate.facts.map((f) => f.label)).toEqual(['Examination', 'Country', 'Board’s receipt']);
    expect(page.details.find((d) => d.label === 'Registration Date')).toBeUndefined();
  });

  it('gives the registration its evidence, reference and the time it was confirmed in East African Time', () => {
    expect(adaptConfirmed(input()).details).toEqual([
      { label: 'Registration Status', value: 'Confirmed', good: true },
      { label: 'Evidence (Candidate number)', value: 'Verified', good: true },
      { label: 'Reference', value: 'EX-27019', good: false },
      { label: 'Registration Date', value: '10 Dec 2026, 14:26', good: false },
    ]);
  });

  it('places the sitting centre, and says how far it is from the registration centre', () => {
    const page = adaptConfirmed(input());
    expect(page.registration).toEqual({ name: 'Lakeview International School', number: 'U0421', hall: '', address: 'Plot 18, Lakeview Road' });
    expect(page.sitting).toEqual({ name: 'Lakeview Annex', number: 'U0422', hall: 'Main Hall', address: 'Plot 22, Annex Close' });
    expect(page.map).toEqual([annex]);
    expect(page.distance).toBe('About 600 m in a straight line from Lakeview International School (U0421)');
    expect(adaptConfirmed(input({ sitting: null })).map).toEqual([main]);
    expect(adaptConfirmed(input({ sitting: null })).distance).toBe('');
  });

  it('lists the papers, and says when a chosen subject has none yet', () => {
    expect(adaptConfirmed(input()).papers).toEqual([
      { date: 'Mon, 10 May 2027', name: 'English', time: '09:00 – 12:00', length: '3h' },
      { date: 'Wed, 19 May 2027', name: 'Physics', time: '14:00 – 16:30', length: '2h 30m' },
    ]);
    expect(adaptConfirmed(input()).papersNote).toBe('');
    expect(adaptConfirmed(input({ subjects: ['ENG', 'PHY', 'ICT'] })).papersNote).toBe('1 of your subjects is not on the timetable yet.');
    expect(adaptConfirmed(input({}, { papers: [] })).papersNote).toBe('Maple has not recorded the UNEB timetable for UCE 2027 yet.');
  });

  it('invites the learner only to a school that is taking applications', () => {
    expect(adaptConfirmed(input()).invitation).toMatchObject({ school: 'Lakeview International School', slug: 'lakeview', points: ['Science laboratories', 'Library', 'Boarding houses'] });
    expect(adaptConfirmed(input()).invitation?.text).toContain('Your exam registration does not enrol you');
    expect(adaptConfirmed(input({}, { school: { ...school, deadline: null } })).invitation).not.toBeNull();
    expect(adaptConfirmed(input({}, { school: { ...school, deadline: '2026-12-20' } })).invitation).toBeNull();
    expect(adaptConfirmed(input({}, { school: null })).invitation).toBeNull();
  });
});
