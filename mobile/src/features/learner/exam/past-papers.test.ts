import type { components } from '@/lib/api/schema';

import { ALL_FILTERS, boardOf, duration, examChips, examLabel, filterOptions, filterRows, pastPaperRows } from './past-papers';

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
  ...over,
});

const ROWS = pastPaperRows([
  paper({ id: 1, exam: 'UCE', subject_name: 'Mathematics', year: 2023, paper: 'Paper 1' }),
  paper({ id: 2, exam: 'UCE', subject_name: 'Physics', year: 2022, paper: 'Paper 1' }),
  paper({ id: 3, exam: 'PLE', subject_name: 'Integrated Science', year: 2022, paper: 'Paper 2', board: 'uneb-ple' }),
  paper({ id: 4, exam: 'KCSE', subject_name: 'Chemistry', year: 2021, paper: 'Paper 2', board: 'knec-kcse' }),
]);

const ids = (rows: readonly { id: string }[]) => rows.map((r) => r.id);

describe('the past papers list from the practice papers the API serves', () => {
  it('names each paper as the design does, its marks one per question', () => {
    const [row] = pastPaperRows([paper({})]);
    expect(row).toEqual({ id: '7', exam: 'UCE', subject: 'Mathematics', year: 2023, paper: 'Paper 1', minutes: 90, marks: 40, board: 'UNEB' });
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

  it('offers All and only the exams it has papers for, in the order learners sit them', () => {
    expect(examChips(ROWS)).toEqual(['All', 'PLE', 'UCE', 'KCSE']);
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

  it('searches by subject, year or paper, every word counting', () => {
    expect(ids(filterRows(ROWS, { ...ALL_FILTERS, query: 'physics' }))).toEqual(['2']);
    expect(ids(filterRows(ROWS, { ...ALL_FILTERS, query: '2022 paper 2' }))).toEqual(['3']);
    expect(ids(filterRows(ROWS, { ...ALL_FILTERS, query: '  uce   2023 ' }))).toEqual(['1']);
    expect(ids(filterRows(ROWS, { ...ALL_FILTERS, query: 'biology' }))).toEqual([]);
  });
});
