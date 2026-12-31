import { EAST, WEST } from '@/features/teacher/activity-form/form-live.fixtures';

import { changedUpload, emptyPaperUpload, KEEP, onlyPlace, paperFields, paperKinds, paperPlaces, type PaperUpload, placeOf, uploadProblem, uploadTitle } from './paper-upload';

const NOW = new Date('2026-12-31T09:00:00Z');
const S4 = { ...EAST, id: 60, level: 'S4', class_level_id: 14 };
const ELSEWHERE = { ...EAST, id: 61, institution_id: 9, institution: 'Hill School', exam: '' };
const paper = (over: Partial<PaperUpload> = {}): PaperUpload => ({ place: '60', kind: 'national', year: '2023', name: ' Paper 1 ', minutes: '150', marks: '100', ...over });

it('offers each class level and subject once, naming the school where there are several', () => {
  expect(paperPlaces([EAST, WEST, S4])).toEqual([{ key: '49', label: 'S1 Mathematics' }, { key: '60', label: 'S4 Mathematics' }]);
  expect(onlyPlace([EAST, WEST])).toBe('49');
  expect(onlyPlace([EAST, S4])).toBe('');
  expect(placeOf(WEST, [EAST, WEST])).toBe('49');
  expect(paperPlaces([EAST, ELSEWHERE])[1].label).toBe('S1 Mathematics · Hill School');
});

it('offers a national paper only for a class that leads to an examination', () => {
  expect(paperKinds(paper(), [S4]).map((k) => k.label)).toEqual(['UCE past paper', 'Mock', 'School exam']);
  expect(changedUpload(paper(), { place: '61' }, [S4, ELSEWHERE]).kind).toBe('mock');
});

it.each([
  [{ place: '' }, 'Choose the class the paper is for.'],
  [{ year: '2027' }, 'Enter the year of the paper, from 1980 to 2026.'],
  [{ name: ' ' }, 'Say which paper it is, such as Paper 1, in up to 40 characters.'],
  [{ minutes: '1.5' }, 'Enter the time the paper allows, from 5 to 300 minutes.'],
  [{ marks: '0' }, 'Enter the paper’s total marks, up to 300.'],
])('names what is missing: %j', (over, says) => {
  expect(uploadProblem(paper(over), NOW)).toBe(says);
});

it('sends the paper’s fields for a class, and none for one kept to the library', () => {
  expect(uploadProblem(paper(), NOW)).toBeNull();
  expect(paperFields(paper())).toEqual({ paper_class_id: '60', paper_kind: 'national', paper_year: '2023', paper_name: 'Paper 1', paper_minutes: '150', paper_marks: '100' });
  expect(uploadProblem(emptyPaperUpload(KEEP), NOW)).toBeNull();
  expect(paperFields(emptyPaperUpload(KEEP))).toEqual({});
});

it('names the file after the paper', () => {
  expect(uploadTitle(paper(), [S4])).toBe('UCE Mathematics 2023 Paper 1');
  expect(uploadTitle(paper({ kind: 'mock' }), [S4])).toBe('Mock Mathematics 2023 Paper 1');
});
