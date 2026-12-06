import { alternativeIntro, alternativeNamed, arrangedLine, arrangementsOf, learnerMatches, noteProblem, withdrawnLine, type Accommodation, type SchoolAccommodations } from './accommodations';

const arrangement = (over: Partial<Accommodation>): Accommodation => ({
  id: 1,
  learner_id: 11,
  learner_name: 'Amina Nakato',
  subject_id: 90,
  subject_code: 'GSC',
  subject_name: 'General Science',
  note: '',
  arranged_by: 'Dr. James Mukasa',
  arranged_at: '2026-12-06T09:00:00Z',
  withdrawn_by: '',
  withdrawn_at: null,
  ...over,
});

const page: SchoolAccommodations = {
  school_id: 1,
  school_name: 'Kampala Hill School',
  alternatives: [
    { subject_id: 90, code: 'GSC', name: 'General Science', replaces: ['Biology', 'Chemistry', 'Physics'], classes: ['S1', 'S2', 'S3', 'S4'] },
    { subject_id: 91, code: 'SGN', name: 'Sign Language', replaces: ['English'], classes: ['S1'] },
  ],
  learners: [
    { id: 11, name: 'Amina Nakato' },
    { id: 12, name: 'Brian Okello' },
    { id: 13, name: 'Brenda Achieng' },
    { id: 14, name: 'Carol Auma' },
  ],
  accommodations: [
    arrangement({}),
    arrangement({ id: 2, learner_id: 13, learner_name: 'Brenda Achieng', subject_id: 91, subject_code: 'SGN', subject_name: 'Sign Language' }),
    arrangement({ id: 3, learner_id: 12, learner_name: 'Brian Okello', withdrawn_by: 'Mary Deputy', withdrawn_at: '2026-12-05T10:00:00Z' }),
  ],
};

describe('school arrangements', () => {
  it('says what an alternative stands in for, in which classes and who may see the list', () => {
    expect(alternativeIntro(page.alternatives[0])).toBe(
      'A learner with special educational needs may take General Science in place of Biology, Chemistry and Physics in S1 – S4 when the school arranges it.',
    );
    expect(alternativeIntro(page.alternatives[1])).toBe('A learner with special educational needs may take Sign Language in place of English in S1 when the school arranges it.');
  });

  it("splits an alternative's arrangements into current and withdrawn", () => {
    const gsc = arrangementsOf(page, 90);
    expect(gsc.current.map((a) => a.learner_name)).toEqual(['Amina Nakato']);
    expect(gsc.withdrawn.map((a) => a.learner_name)).toEqual(['Brian Okello']);
    expect(arrangementsOf(page, 91).current.map((a) => a.learner_name)).toEqual(['Brenda Achieng']);
  });

  it('finds learners by name, leaving out those it is already arranged for', () => {
    expect(learnerMatches(page, 90, 'br').map((l) => l.name)).toEqual(['Brian Okello', 'Brenda Achieng']);
    expect(learnerMatches(page, 91, 'br').map((l) => l.name)).toEqual(['Brian Okello']);
    expect(learnerMatches(page, 90, '  ')).toEqual([]);
    expect(learnerMatches(page, 90, 'amina')).toEqual([]);
  });

  it('says who arranged and who withdrew an arrangement, and when', () => {
    expect(arrangedLine(page.accommodations[0])).toBe('Arranged by Dr. James Mukasa on Dec 6, 2026.');
    expect(withdrawnLine(page.accommodations[2])).toBe('Withdrawn by Mary Deputy on Dec 5, 2026.');
  });

  it('keeps the note short', () => {
    expect(noteProblem('Agreed with the family.')).toBeNull();
    expect(noteProblem('x'.repeat(501))).toBe('Keep the note to 500 characters (it has 501).');
  });

  it("finds the alternative a Subjects row names", () => {
    expect(alternativeNamed(page, 'Sign Language')?.subject_id).toBe(91);
    expect(alternativeNamed(page, 'French')).toBeUndefined();
    expect(alternativeNamed(null, 'Sign Language')).toBeUndefined();
  });
});
