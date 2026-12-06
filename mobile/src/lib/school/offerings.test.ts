import { electiveRule, offeredIds, offeringGroups, offeringNote, offeringProblem, subjectOffering, toggleOffered, type OfferingClass, type SchoolOfferings } from './offerings';

const subject = (id: number, code: string, name: string, group = '', offered = true) => ({ id, code, name, group, offered });

const s1: OfferingClass = {
  class_level_id: 11,
  class_name: 'S1',
  level_name: 'Lower Secondary',
  set: false,
  updated_by: '',
  updated_at: null,
  min_electives: 1,
  max_electives: 1,
  compulsory: [subject(1, 'ENG', 'English'), subject(2, 'MATH', 'Mathematics')],
  electives: [subject(3, 'FRE', 'French', 'Electives'), subject(4, 'AGR', 'Agriculture', 'Electives'), subject(5, 'ICT', 'ICT', 'Electives')],
};
const s3: OfferingClass = {
  ...s1,
  class_level_id: 13,
  class_name: 'S3',
  set: true,
  updated_by: 'Grace Namata',
  updated_at: '2026-12-06T09:00:00Z',
  min_electives: 1,
  max_electives: 2,
  electives: [subject(4, 'AGR', 'Agriculture', 'Practical (pre-vocational)', true), subject(3, 'FRE', 'French', 'Languages', false), subject(6, 'RE', 'Religious Education', 'Religious Education', true)],
};
const s5: OfferingClass = { ...s1, class_level_id: 15, class_name: 'S5', min_electives: null, max_electives: null, electives: [subject(7, 'ECON', 'Economics')] };

describe("a school's subject matrix", () => {
  it('starts from the electives the school offers', () => {
    expect(offeredIds(s1)).toEqual([3, 4, 5]);
    expect(offeredIds(s3)).toEqual([4, 6]);
  });

  it('groups electives as the curriculum does, in the order they come', () => {
    expect(offeringGroups(s3).map((g) => [g.name, g.subjects.map((s) => s.code)])).toEqual([
      ['Practical (pre-vocational)', ['AGR']],
      ['Languages', ['FRE']],
      ['Religious Education', ['RE']],
    ]);
    expect(offeringGroups(s5).map((g) => g.name)).toEqual(['Electives']);
  });

  it('ticks and unticks an elective without changing the list it was given', () => {
    const ids = [3, 4];
    expect(toggleOffered(ids, 5)).toEqual([3, 4, 5]);
    expect(toggleOffered(ids, 3)).toEqual([4]);
    expect(ids).toEqual([3, 4]);
  });

  it('says how many electives learners take, where the curriculum says', () => {
    expect(electiveRule(s1)).toBe('S1 learners take exactly one elective.');
    expect(electiveRule(s3)).toBe('S3 learners take one or two electives.');
    expect(electiveRule(s5)).toBeNull();
  });

  it('asks for enough electives for learners to choose', () => {
    expect(offeringProblem(s1, [])).toBe('Offer at least one elective in S1, so its learners can choose.');
    expect(offeringProblem(s1, [3])).toBeNull();
    expect(offeringProblem(s5, [])).toBeNull();
  });

  it('says whether the school has chosen yet, and who did', () => {
    expect(offeringNote(s1)).toBe('Not set up yet: S1 offers every elective until you choose.');
    expect(offeringNote(s3)).toBe('Set by Grace Namata on Dec 6, 2026.');
  });

  it('reads where a subject is offered for the Academics table', () => {
    const page: SchoolOfferings = { school_id: 1, school_name: 'Kampala Hill', classes: [s1, s3, s5] };
    expect(subjectOffering(page, 'FRE')).toEqual({ classes: ['S1'], offered: true });
    expect(subjectOffering(page, 'AGR')).toEqual({ classes: ['S1', 'S3'], offered: true });
    expect(subjectOffering({ ...page, classes: [s3] }, 'FRE')).toEqual({ classes: [], offered: false });
    expect(subjectOffering(page, 'MATH')).toBeNull();
  });
});
