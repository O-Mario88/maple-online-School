import type { components } from '@/lib/api/schema';

import { ALL_FILTERS, allRows, attemptTitle, attemptWhen, boardOf, duration, examChips, examLabel, filterOptions, filterRows, pastPaperRows, shortPaper, subjectIcon } from './past-papers';

type ApiSummary = components['schemas']['PracticePaperList']['papers'][number];

const paper = (over: Partial<ApiSummary>): ApiSummary => ({
  id: 7,
  board: 'uneb-uce',
  subject: 'mathematics',
  year: 2023,
  paper: 'Paper 1',
  exam: 'UCE',
  subject_name: 'Mathematics',
  title: 'UCE Mathematics - 2023 Paper 1',
  section: 'Section A',
  minutes: 90,
  questions: 40,
  marks: 40,
  saved: false,
  label: 'unclassified',
  source: '',
  permitted_use: 'unrecorded',
  ...over,
});

const ROWS = pastPaperRows([
  paper({ id: 1, exam: 'UCE', subject_name: 'Mathematics', year: 2023, paper: 'Paper 1' }),
  paper({ id: 2, exam: 'UCE', subject_name: 'Physics', year: 2022, paper: 'Paper 1', saved: true }),
  paper({ id: 3, exam: 'PLE', subject_name: 'Integrated Science', year: 2022, paper: 'Paper 2', board: 'uneb-ple' }),
  paper({ id: 4, exam: 'KCSE', subject_name: 'Chemistry', year: 2021, paper: 'Paper 2', board: 'knec-kcse' }),
]);

const ids = (rows: readonly { id: string }[]) => rows.map((r) => r.id);

describe('the past papers list from the practice papers the API serves', () => {
  it('names each paper as the design does, its marks one per question', () => {
    const [row] = pastPaperRows([paper({})]);
    expect(row).toEqual({ id: '7', exam: 'UCE', subject: 'Mathematics', year: 2023, paper: 'Paper 1', minutes: 90, marks: 40, board: 'UNEB', saved: false, kind: null });
  });

  it("gives a paper's full marks where the exam sets more than its questions", () => {
    expect(pastPaperRows([paper({ questions: 4, marks: 100 })])[0].marks).toBe(100);
  });

  it('names what kind of paper it is once the curriculum review labelled its sitting', () => {
    expect(pastPaperRows([paper({ label: 'official_uneb' })])[0]).toMatchObject({ kind: 'Official UNEB', board: 'UNEB' });
    for (const own of [paper({ label: 'sample' }), paper({ label: 'maple_practice' }), paper({ permitted_use: 'maple_original' })]) expect(pastPaperRows([own])[0]).toMatchObject({ kind: 'Maple practice', board: 'Maple' });
    expect(pastPaperRows([paper({ label: 'cbc' })])[0].kind).toBe('CBC paper');
    expect(pastPaperRows([paper({ label: 'unclassified' })])[0].kind).toBeNull();
  });

  it('reads the examining body from the board in the address', () => {
    expect(boardOf('uneb-uce')).toBe('UNEB');
    expect(boardOf('knec')).toBe('KNEC');
    expect(boardOf('')).toBe('');
  });

  it('says how long a paper takes as the design does', () => {
    expect(duration(89)).toBe('89 min');
    expect(duration(120)).toBe('2 h');
    expect(duration(150)).toBe('2 h 30 min');
  });

  it('names the primary exam as the design does', () => {
    expect(examLabel('PLE')).toBe('Primary (PLE)');
    expect(examLabel('UCE')).toBe('UCE');
  });

  it('offers All and only the exams it has papers for, in the design order', () => {
    expect(examChips(ROWS)).toEqual(['All', 'UCE', 'PLE', 'KCSE']);
    expect(examChips([])).toEqual([]);
  });

  it('offers the subjects, years (newest first), papers and boards the list has', () => {
    expect(filterOptions(ROWS)).toEqual({
      subjects: ['Chemistry', 'Integrated Science', 'Mathematics', 'Physics'],
      years: [2023, 2022, 2021],
      papers: ['Paper 1', 'Paper 2'],
      boards: ['KNEC', 'UNEB'],
    });
  });

  it('shows every paper with no filter, and keeps the list when the chosen exam is gone', () => {
    expect(ids(filterRows(ROWS, ALL_FILTERS))).toEqual(['1', '2', '3', '4']);
    expect(ids(filterRows(ROWS, { ...ALL_FILTERS, exam: 'UACE' }))).toEqual(['1', '2', '3', '4']);
  });

  it('filters by exam, subject, year, paper and board together', () => {
    expect(ids(filterRows(ROWS, { ...ALL_FILTERS, exam: 'UCE' }))).toEqual(['1', '2']);
    expect(ids(filterRows(ROWS, { ...ALL_FILTERS, year: 2022 }))).toEqual(['2', '3']);
    expect(ids(filterRows(ROWS, { ...ALL_FILTERS, year: 2022, paper: 'Paper 2' }))).toEqual(['3']);
    expect(ids(filterRows(ROWS, { ...ALL_FILTERS, subject: 'Physics' }))).toEqual(['2']);
    expect(ids(filterRows(ROWS, { ...ALL_FILTERS, board: 'KNEC' }))).toEqual(['4']);
  });

  it('narrows to the saved papers with the others', () => {
    expect(ids(filterRows(ROWS, { ...ALL_FILTERS, saved: true }))).toEqual(['2']);
    expect(ids(filterRows(ROWS, { ...ALL_FILTERS, saved: true, year: 2023 }))).toEqual([]);
  });

  it("draws a subject's own icon, a document for the rest", () => {
    expect(subjectIcon('Mathematics')).toBe('calculator');
    expect(subjectIcon('Physics')).toBe('atom');
    expect(subjectIcon('Chemistry')).toBe('flask');
    expect(subjectIcon('Biology')).toBe('leaf');
    expect(subjectIcon('Integrated Science')).toBe('flask');
    expect(subjectIcon('History')).toBe('doc');
  });

  it('names an attempt by its paper as the design does, else by the title it was kept under', () => {
    expect(shortPaper('Paper 1')).toBe('P1');
    expect(shortPaper('Section A')).toBe('Section A');
    expect(attemptTitle({ paper_id: 2, title: 'UCE Physics - 2022 Paper 1' }, ROWS)).toBe('UCE Physics 2022 – P1');
    expect(attemptTitle({ paper_id: 99, title: 'UCE Biology - 2021 Paper 2' }, ROWS)).toBe('UCE Biology - 2021 Paper 2');
  });

  it('searches by subject, year or paper, every word counting', () => {
    expect(ids(filterRows(ROWS, { ...ALL_FILTERS, query: 'physics' }))).toEqual(['2']);
    expect(ids(filterRows(ROWS, { ...ALL_FILTERS, query: '2022 paper 2' }))).toEqual(['3']);
    expect(ids(filterRows(ROWS, { ...ALL_FILTERS, query: '  uce   2023 ' }))).toEqual(['1']);
    expect(ids(filterRows(ROWS, { ...ALL_FILTERS, query: 'biology' }))).toEqual([]);
  });
});

describe('when an attempt was made', () => {
  it('reads as the design writes it, in the learner\'s own time', () => {
    expect(attemptWhen(new Date(2026, 2, 24, 10, 24).toISOString())).toBe('24 Mar, 10:24 AM');
    expect(attemptWhen(new Date(2026, 2, 3, 16, 5).toISOString())).toBe('3 Mar, 4:05 PM');
    expect(attemptWhen(new Date(2026, 11, 1, 0, 0).toISOString())).toBe('1 Dec, 12:00 AM');
    expect(attemptWhen(new Date(2026, 11, 1, 12, 30).toISOString())).toBe('1 Dec, 12:30 PM');
  });

  it('leaves out a time it cannot read', () => {
    expect(attemptWhen('not a date')).toBe('');
  });
});

describe('a paper whose name a teacher typed', () => {
  const uploaded = (id: number, name: string) =>
    ({ id, exam: 'UCE', subject_name: 'Mathematics', year: 2024, paper: name, minutes: 120, marks: 80, board: 'UNEB', saved: false, teacher: 'Tessa' }) as Parameters<typeof allRows>[1][number];

  it('is one Paper 1 in the list and in the filter, however it was typed', () => {
    const rows = allRows([paper({ paper: 'Paper 1' })], [uploaded(1, 'paper 1'), uploaded(2, ' PAPER  1 '), uploaded(3, 'Mock, second half')]);
    expect(rows.map((r) => r.paper)).toEqual(['Paper 1', 'Paper 1', 'Mock, second half', 'Paper 1']);
    expect(filterOptions(rows).papers).toEqual(['Mock, second half', 'Paper 1']);
  });
});
