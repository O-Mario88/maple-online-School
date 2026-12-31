/**
 * School admin › Rosters in a real build is the design's own Roster Manager (RosterDesk / RosterPhone, frame and all)
 * on the school's imports from the Go API; its controls go to the API or save the file they name: fixing an email,
 * mapping a column, removing and importing ticked rows, parent claim codes, templates and the rows to fix.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';
import type { components } from '@/lib/api/schema';

type Page = components['schemas']['RosterPage'];

const row = (n: number, first: string, status: 'ready' | 'missing_email' | 'check' | 'duplicate', email: string) => ({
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
      { column: 'Last Name', field: 'Last Name', detected: 'Last Name' },
      { column: 'Parent Email', field: 'Parent Email', detected: 'Parent Email' },
    ],
    summary: { total: 320, ready: 280, review: 32, duplicates: 8, missing: 0 },
    rows: [row(1, 'Daniel', 'ready', 'daniel@gmail.com'), { ...row(2, 'John', 'missing_email', ''), gender: 'Female' }, { ...row(3, 'Peter', 'duplicate', 'peter@gmail.com'), class: 'P4B' }],
    imported: 0,
  },
  recent: [{ id: 4, file_name: 'New Admissions.csv', audience: 'students', completed_at: '2026-10-25T09:00:00Z', imported: 45, errors: 0 }],
  fields: ['First Name', 'Last Name', 'Date of Birth', 'Gender', 'Class / Grade', 'Parent Phone', 'Parent Email', 'Admission No.', 'Skip this column'],
  templates: [{ audience: 'students', name: 'Student Roster Template (CSV)', file: 'student-roster-template.csv', columns: ['First Name', 'Last Name'] }],
};

const done = (detail: string) => Promise.resolve({ ok: true, detail });
const mockActions = {
  upload: jest.fn(),
  addRow: jest.fn(),
  setMapping: jest.fn(),
  resetMapping: jest.fn(),
  fixRow: jest.fn(),
  remove: jest.fn(),
  importRows: jest.fn(),
  claimCodes: jest.fn(),
};
let mockQuery: { data?: Page; isError: boolean } = { isError: false };
const mockRefetch = jest.fn();
jest.mock('@/lib/school/roster-import-queries', () => ({
  useRosterPage: () => ({ ...mockQuery, refetch: mockRefetch }),
  useRosterActions: () => mockActions,
}));
// The learners card has its own tests (admin/school-learners.render.test.tsx).
jest.mock('@/lib/school/learners', () => ({ ...jest.requireActual('@/lib/school/learners'), useSchoolLearners: () => mockLearners }));
const mockLearners = {
  page: {
    counts: { learners: 1, no_class: 1, no_badge: 1 }, streams: [], count: 1, page: 1, page_size: 25,
    learners: [{ id: 501, name: 'Moses Kato', admission: 'AHS-004', class_id: null, class: '', subject_classes: [], parents: [], badge: false, active: true }],
  },
  failed: false, retry: jest.fn(), view: { q: '', cls: '', status: 'active' }, setView: jest.fn(),
  makeBadges: () => Promise.resolve({ badges: [{ learner_id: 501, name: 'Moses Kato', class: '', badge: 'ABCDEFGHJK23', pin: '4071' }], problem: null }),
};
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ isPending: false, data: { full_name: 'Mary Nakato', role: 'teacher', children: [], memberships: [{ institution_id: 7, institution_name: 'Kampala Hill School', role: 'headteacher', status: 'active' }] } }),
}));
jest.mock('@/lib/inbox/queries', () => ({ ...jest.requireActual('@/lib/inbox/queries'), useUnreadCount: () => ({ data: 3 }) }));
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));
const mockSaveCsv = jest.fn();
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: (...a: unknown[]) => mockSaveCsv(...a) }));
const mockSaveFile = jest.fn();
jest.mock('@/lib/files/save-file', () => ({ saveFile: (...a: unknown[]) => mockSaveFile(...a) }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { LiveRosters } from './LiveRosters';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveRosters />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));
const settle = () => act(async () => undefined);

describe('the Roster Manager on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: PAGE, isError: false };
    mockToast.mockReset();
    mockSaveCsv.mockReset().mockResolvedValue(undefined);
    mockSaveFile.mockReset().mockResolvedValue(undefined);
    Object.values(mockActions).forEach((f) => f.mockReset().mockImplementation(() => done('Done.')));
    mockActions.claimCodes.mockImplementation(() =>
      Promise.resolve({
        outcome: { ok: true, detail: 'Parent Claim cards ready for 2 families.' },
        codes: [{ n: 1, learner: 'Daniel Okello', class: 'P4A', phone: '+256 772 123 456', email: 'd@x.co', code: 'ABCD-EFGH', expires_at: '2027-01-08T00:00:00Z' }],
      }),
    );
  });

  it('draws the API’s import in the design: its file, summary, rows and tabs', async () => {
    await draw();
    expect(screen.getByText('Roster Manager')).toBeTruthy();
    expect(screen.getByText('Primary 4 Students.csv')).toBeTruthy();
    expect(screen.getByText('12,450 KB  •  320 rows')).toBeTruthy();
    expect(screen.getByText('All (320)')).toBeTruthy();
    expect(screen.getByText('Ready to Import (280)')).toBeTruthy();
    expect(screen.getByText('Needs Review (32)')).toBeTruthy();
    expect(screen.getByText('Duplicates (8)')).toBeTruthy();
    expect(screen.getByText('Daniel')).toBeTruthy();
    expect(screen.getByText('Duplicate')).toBeTruthy();
  });

  it('keeps the frame when the roster can’t load, and says so', async () => {
    mockQuery = { isError: true };
    await draw();
    expect(screen.getByText('Roster Manager')).toBeTruthy();
    expect(screen.getByText('Could not load the roster.')).toBeTruthy();
  });

  it('saves a typed parent email to the API', async () => {
    await draw();
    await act(async () => fireEvent.changeText(screen.getByLabelText('Parent email'), 'john@gmail.com'));
    expect(mockActions.fixRow).toHaveBeenCalledWith(9, 2, { 'Parent Email': 'john@gmail.com' });
  });

  it('moves a column on to the next field no other column fills', async () => {
    await draw();
    await press('First Name maps to First Name. Tap to change');
    expect(mockActions.setMapping).toHaveBeenCalledWith(9, ['Date of Birth', 'Last Name', 'Parent Email']);
  });

  it('resets the mapping on the API', async () => {
    await draw();
    await press('Reset Mapping');
    await settle();
    expect(mockActions.resetMapping).toHaveBeenCalledWith(9);
    expect(mockToast).toHaveBeenCalledWith('Done.');
  });

  it('imports and removes the ticked rows', async () => {
    await draw();
    await act(async () => fireEvent.press(screen.getAllByRole('checkbox')[0]));
    await press('Import Selected');
    await settle();
    expect(mockActions.importRows).toHaveBeenCalledWith(9, [1]);
    await act(async () => fireEvent.press(screen.getAllByRole('checkbox')[1]));
    await press('Remove Selected');
    await settle();
    expect(mockActions.remove).toHaveBeenCalledWith(9, [2]);
  });

  it('saves the parent claim cards to print, each with its QR code, and texts them from the sandbox', async () => {
    await draw();
    await press('Print QR Codes');
    await settle();
    expect(mockActions.claimCodes).toHaveBeenCalledWith(9, 'print', []);
    expect(mockSaveFile).toHaveBeenCalledWith('parent-claim-cards.html', expect.any(ArrayBuffer), 'text/html');
    const html = new TextDecoder().decode(mockSaveFile.mock.calls[0][1]);
    expect(html).toContain('ABCD-EFGH');
    expect(html).toContain('<svg ');
    expect(html).toContain('Kampala Hill School');
    expect(mockToast).toHaveBeenCalledWith('Parent Claim cards ready for 2 families. Saved as parent-claim-cards.html: open it to print the cards.');
    await press('Send via SMS');
    await settle();
    expect(mockActions.claimCodes).toHaveBeenCalledWith(9, 'sms', []);
  });

  it('saves a template, the rows to fix, and says the import history', async () => {
    await draw();
    await press('Download Student Roster Template (CSV)');
    await settle();
    expect(mockSaveCsv).toHaveBeenCalledWith('student-roster-template.csv', 'First Name,Last Name\n');
    await press('Export Errors');
    await settle();
    expect(mockSaveCsv).toHaveBeenCalledWith('roster-rows-to-fix.csv', expect.stringContaining('2,John'));
    await press('View Import History');
    expect(mockToast).toHaveBeenCalledWith('1 import in the last 120 days: 45 records added, no errors.');
  });

  it('filters the records by class and gender from the Filters panel, and clears them', async () => {
    await draw();
    await press('Filters');
    expect(screen.getByText('Filter records')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByRole('tab', { name: 'P4A' })));
    await act(async () => fireEvent.press(screen.getByRole('tab', { name: 'Female' })));
    await press('Apply');
    expect(screen.getByText('John')).toBeTruthy();
    expect(screen.queryByText('Daniel')).toBeNull();
    expect(screen.queryByText('Peter')).toBeNull();
    expect(screen.getByRole('button', { name: 'Filters (2)' })).toBeTruthy();
    await press('Filters (2)');
    await press('Clear');
    expect(screen.getByText('Daniel')).toBeTruthy();
    expect(screen.getByText('Peter')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Filters' })).toBeTruthy();
  });

  it('opens a row’s options: edits its details on the API, imports it, or removes it', async () => {
    await draw();
    await press('Options for row 1');
    expect(screen.getByText('Daniel Okello')).toBeTruthy();
    await press(/^Edit details/);
    await act(async () => fireEvent.changeText(screen.getByLabelText('Last Name'), 'Okot'));
    await press('Save changes');
    await settle();
    expect(mockActions.fixRow).toHaveBeenCalledWith(9, 1, { 'Last Name': 'Okot' });
    await press('Options for row 1');
    await press(/^Import this record/);
    await settle();
    expect(mockActions.importRows).toHaveBeenCalledWith(9, [1]);
    await press('Options for row 3');
    expect(screen.getByText(/already at the school/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Import this record/ })).toBeNull();
    await press(/^Remove from import/);
    await settle();
    expect(mockActions.remove).toHaveBeenCalledWith(9, [3]);
  });

  it('adds someone by hand from Add Individual', async () => {
    await draw();
    await press('Add Individual');
    await act(async () => fireEvent.changeText(screen.getByLabelText('First Name'), 'Grace'));
    await act(async () => fireEvent.changeText(screen.getByLabelText('Last Name'), 'Akol'));
    await press('Add student');
    await settle();
    expect(mockActions.addRow).toHaveBeenCalledWith('students', { 'First Name': 'Grace', 'Last Name': 'Akol' });
  });

  it('labels a teacher import’s contact fields as the teacher’s own, not a parent’s', async () => {
    mockQuery = { data: { ...PAGE, open: { ...PAGE.open!, audience: 'teachers' } }, isError: false };
    await draw();
    expect(screen.getByText('Phone')).toBeTruthy();
    // The table's heading and the mapped column both say Email.
    expect(screen.getAllByText('Email')).toHaveLength(2);
    expect(screen.queryByText('Parent Phone')).toBeNull();
    expect(screen.getByLabelText('Parent Email maps to Email. Tap to change')).toBeTruthy();
  });

  it('asks for a teacher’s own phone and email when one is added by hand, and saves them to the fields Maple reads', async () => {
    mockQuery = { data: { ...PAGE, open: { ...PAGE.open!, audience: 'teachers' } }, isError: false };
    await draw();
    await press('Add Individual');
    await act(async () => fireEvent.changeText(screen.getByLabelText('First Name'), 'Sarah'));
    await act(async () => fireEvent.changeText(screen.getByLabelText('Last Name'), 'Nambi'));
    await act(async () => fireEvent.changeText(screen.getAllByLabelText('Email').at(-1)!, 'sarah@school.ug'));
    expect(screen.queryByLabelText('Parent Email')).toBeNull();
    await press('Add teacher');
    await settle();
    expect(mockActions.addRow).toHaveBeenCalledWith('teachers', { 'First Name': 'Sarah', 'Last Name': 'Nambi', 'Parent Email': 'sarah@school.ug' });
  });

  it('opens on the drop zone on a phone, as the design does; Import Roster shows the open import to import its ready rows', async () => {
    await draw(false);
    expect(screen.getByText('Drag & drop your Excel or CSV file')).toBeTruthy();
    expect(screen.queryByText('Daniel Okello')).toBeNull();
    await press('Import Roster');
    expect(screen.getByText('Daniel Okello')).toBeTruthy();
    await press('Import 280 Ready Records');
    await settle();
    expect(mockActions.importRows).toHaveBeenCalledWith(9, [1]);
  });
});

it('lists the learners in the school above the import, and saves the sheet of badges it makes', async () => {
  mockSaveFile.mockResolvedValue(undefined);
  mockQuery = { data: PAGE, isError: false };
  await draw();
  await settle();
  expect(screen.getByText('Learners in your school')).toBeTruthy();
  expect(screen.getByText('Moses Kato')).toBeTruthy();
  await press('Print badges');
  await press('Make and print badges');
  const [name, bytes] = mockSaveFile.mock.calls.at(-1)!;
  expect(name).toBe('sign-in-badges.html');
  expect(new TextDecoder().decode(bytes as ArrayBuffer)).toContain('ABCD EFGH JK23');
  await act(async () => fireEvent.press(screen.getByRole('tab', { name: 'Parents' })));
  expect(screen.queryByText('Learners in your school')).toBeNull();
});
