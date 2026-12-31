import type { components } from '@/lib/api/schema';

import { errorsCsv, importHistory, needsReview, rosterDesign, statusLabel, templateCsv } from './roster-import';

type Page = components['schemas']['RosterPage'];

const row = (n: number, first: string, status: 'ready' | 'missing_email' | 'check' | 'duplicate', email = `${first.toLowerCase()}@gmail.com`) => ({
  n,
  first,
  last: 'Okello',
  class: 'P4A',
  birth: '2015-03-12',
  gender: 'Male',
  phone: '+256 772 123 456',
  email,
  admission: '',
  status,
  problems: [],
});

const PAGE: Page = {
  open: {
    id: 9,
    audience: 'students',
    file_name: 'Primary 4 Students.csv',
    file_bytes: 12748800,
    created_at: '2026-12-09T09:00:00Z',
    mapping: [
      { column: 'First Name', field: 'First Name', detected: 'First Name' },
      { column: 'Class', field: 'Class / Grade', detected: 'Class / Grade' },
    ],
    summary: { total: 320, ready: 280, review: 32, duplicates: 8, missing: 0 },
    rows: [row(1, 'Daniel', 'ready'), row(3, 'John', 'missing_email', ''), row(5, 'Peter', 'duplicate')],
    imported: 0,
  },
  recent: [
    { id: 1, file_name: 'Primary 4 Students.csv', audience: 'students', completed_at: new Date(2026, 11, 9, 10, 24).toISOString(), imported: 120, errors: 0 },
    { id: 2, file_name: 'New Admissions.csv', audience: 'students', completed_at: new Date(2026, 9, 25, 12, 0).toISOString(), imported: 45, errors: 0 },
    { id: 3, file_name: 'Student Updates.csv', audience: 'students', completed_at: new Date(2026, 9, 20, 12, 0).toISOString(), imported: 0, errors: 3 },
  ],
  fields: ['First Name', 'Last Name', 'Date of Birth', 'Gender', 'Class / Grade', 'Parent Phone', 'Parent Email', 'Admission No.', 'Skip this column'],
  templates: [
    { audience: 'students', name: 'Student Roster Template (CSV)', file: 'student-roster-template.csv', columns: ['First Name', 'Last Name', 'Class'] },
    { audience: 'teachers', name: 'Teacher Roster Template (CSV)', file: 'teacher-roster-template.csv', columns: ['First Name', 'Email'] },
  ],
};

const NOW = new Date(2026, 11, 9, 15, 0);

it('says what to put right in a row, in its cell and in the saved list', () => {
  const problems = [
    { field: 'Date of Birth', why: '31/02/2007 is not a date. Write it like 2014-09-14.' },
    { field: 'Class / Grade', why: 'There is no class called S9.' },
  ];
  const page: Page = { ...PAGE, open: { ...PAGE.open!, rows: [{ ...row(1, 'Moses', 'check'), problems }] } };
  const [moses] = rosterDesign(page, NOW).roster.rows;
  expect(statusLabel(moses)).toBe('Check birth date, class');
  expect(needsReview(moses)).toBe(true);
  expect(errorsCsv([moses])).toContain('31/02/2007 is not a date. Write it like 2014-09-14. There is no class called S9.');
});

describe('the Roster Manager as the design draws it', () => {
  const d = rosterDesign(PAGE, NOW);

  it('names the open file with its size in kilobytes and its rows', () => {
    expect(d.importId).toBe(9);
    expect(d.audience).toBe('Students');
    expect(d.roster.file).toEqual({ name: 'Primary 4 Students.csv', size: '12,450 KB', rows: 320 });
  });

  it('shows each column beside the field it fills, and the fields a column can fill', () => {
    expect(d.roster.mapping).toEqual([
      ['First Name', 'First Name'],
      ['Class', 'Class / Grade'],
    ]);
    expect(d.roster.fields.at(-1)).toBe('Skip this column');
  });

  it('keeps the summary as the API counts it and the rows with the design’s status words', () => {
    expect(d.roster.summary).toEqual({ total: 320, ready: 280, review: 32, duplicates: 8, missing: 0 });
    expect(d.roster.rows.map((r) => [r.n, r.first, r.cls, r.dob, r.status])).toEqual([
      [1, 'Daniel', 'P4A', '2015-03-12', 'Ready'],
      [3, 'John', 'P4A', '2015-03-12', 'Missing email'],
      [5, 'Peter', 'P4A', '2015-03-12', 'Duplicate'],
    ]);
  });

  it('lists finished imports as today’s time or their date, with their records or errors', () => {
    expect(d.roster.recent).toEqual([
      { name: 'Primary 4 Students.csv', when: 'Today, 10:24 AM', status: 'Completed', detail: '120 records' },
      { name: 'New Admissions.csv', when: 'Oct 25, 2026', status: 'Completed', detail: '45 records' },
      { name: 'Student Updates.csv', when: 'Oct 20, 2026', status: 'Completed (with errors)', detail: '3 errors' },
    ]);
  });

  it('offers the templates by name', () => {
    expect(d.roster.templates).toEqual(['Student Roster Template (CSV)', 'Teacher Roster Template (CSV)']);
  });

  it('has an empty import with nothing open, so the page waits for a file', () => {
    const none = rosterDesign({ ...PAGE, open: null }, NOW);
    expect(none.importId).toBeNull();
    expect(none.roster.rows).toEqual([]);
    expect(none.roster.mapping).toEqual([]);
    expect(none.roster.summary).toEqual({ total: 0, ready: 0, review: 0, duplicates: 0, missing: 0 });
    expect(none.roster.file.rows).toBe(0);
  });

  it('counts one record and one error in the singular', () => {
    const one = rosterDesign({ ...PAGE, recent: [{ ...PAGE.recent[0], imported: 1 }, { ...PAGE.recent[2], errors: 1 }] }, NOW);
    expect(one.roster.recent.map((r) => r.detail)).toEqual(['1 record', '1 error']);
  });
});

describe('the roster’s files', () => {
  it('writes a template as its headings', () => {
    expect(templateCsv(PAGE.templates[0])).toBe('First Name,Last Name,Class\n');
  });

  it('exports the rows that need fixing with why, quoting what needs it', () => {
    const d = rosterDesign(PAGE, NOW);
    const csv = errorsCsv([...d.roster.rows, { ...d.roster.rows[0], n: 7, first: 'Grace, Ann', status: 'Missing email' }]);
    expect(csv.split('\n')[0]).toBe('Row,First Name,Last Name,Class,Date of Birth,Gender,Parent Phone,Parent Email,Status');
    expect(csv).toContain('3,John,Okello,P4A,2015-03-12,Male,+256 772 123 456,,Missing email');
    expect(csv).toContain('5,Peter,Okello');
    expect(csv).toContain('7,"Grace, Ann"');
    expect(csv).not.toContain('1,Daniel');
  });
});

describe('the import history', () => {
  it('sums the finished imports', () => {
    expect(importHistory(PAGE.recent)).toBe('3 imports in the last 120 days: 165 records added, 3 errors.');
    expect(importHistory([])).toBe('No finished imports in the last 120 days.');
    expect(importHistory([PAGE.recent[1]])).toBe('1 import in the last 120 days: 45 records added, no errors.');
  });
});
