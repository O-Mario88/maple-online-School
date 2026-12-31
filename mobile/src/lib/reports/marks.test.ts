import type { SubjectMark } from '@/lib/reports/queries';

import { mySubjects, parseMark, termAverage } from './marks';

describe('parseMark', () => {
  it.each([
    ['17', 20, 17],
    [' 17.5 ', 20, 17.5],
    ['0', 80, 0],
    ['80', 80, 80],
  ])('accepts %s out of %i', (text, max, want) => {
    expect(parseMark(text, max)).toBe(want);
  });

  it.each([
    ['', 20],
    ['21', 20],
    ['-1', 80],
    ['abc', 80],
  ])('rejects %s out of %i', (text, max) => {
    expect(parseMark(text, max)).toBeNull();
  });
});

describe('a learner’s subjects and term average', () => {
  const mark = (subject: string, total: string | null, grade: string | null = 'A') =>
    ({ id: subject.length, student: 1, student_name: 'Daniel', assigned_class: 1, class_title: 'Primary 4A', subject_name: subject, out_of_100: true, term: 1, term_name: 'Term 3 2026', formative_score: '0', summative_score: '0', total_score: total, grade_letter: grade, descriptor: null }) as SubjectMark;

  it('lists each marked subject, best first, with its grade', () => {
    expect(mySubjects([mark('Mathematics', '92.00', 'A*'), mark('English', '86.00'), mark('Science', null, null)])).toEqual([
      { subject: 'Mathematics', score: 92, grade: 'A*' },
      { subject: 'English', score: 86, grade: 'A' },
    ]);
  });

  it('averages the subject totals the way the report card does', () => {
    expect(termAverage([mark('Mathematics', '92.00'), mark('English', '86.00')])).toBe(89);
    expect(termAverage([mark('Science', null)])).toBeNull();
  });
});
