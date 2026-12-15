import { render, screen } from '@testing-library/react-native';

import { schoolHomeFromApi, type SchoolHomeSources } from './school-home-data';
import { LiveSchoolHomeAudit, LiveSchoolHomeClassMastery, LiveSchoolHomeStats } from './LiveSchoolHome';

const mockWorkspace = jest.fn();
const mockSettings = jest.fn();

jest.mock('./workspace-api', () => ({
  useSchoolWorkspace: (mod: string) => mockWorkspace(mod),
}));
jest.mock('@/features/school/admin/settings-api', () => ({
  useSchoolSettings: () => mockSettings(),
}));

const SAMPLE_SOURCES: SchoolHomeSources = {
  attendance: {
    stats: [
      { label: 'Students', value: '1,248', sub: 'Present: 1,181 (94.6%)' },
      { label: 'Teachers', value: '87', sub: 'Present: 85 (97.7%)' },
    ],
    byClass: [
      { grade: 'Primary 4', enrolled: 162, present: 156, rate: '96.3%' },
      { grade: 'Primary 5', enrolled: 148, present: 140, rate: '94.6%' },
    ],
  },
  ledger: {
    totals: { fees: 1200000, paid: 920000, outstanding: 280000 },
  },
  settingsLog: [
    { id: 8, when: 'Oct 18, 10:24 AM', user: 'Mary N.', action: 'Updated student record', detail: 'Daniel Okello (P4A)' },
    { id: 7, when: 'Oct 18, 09:15 AM', user: 'Peter O.', action: 'Created new class', detail: 'Primary 5B' },
  ],
};

describe('schoolHomeFromApi', () => {
  it('computes student/teacher attendance, fee collection, class coverage and audit rows', () => {
    const view = schoolHomeFromApi(SAMPLE_SOURCES);
    expect(view.studentAttendance).toBeCloseTo(0.946, 3);
    expect(view.teacherAttendance).toBeCloseTo(0.977, 3);
    expect(view.feeCollection).toBeCloseTo(920000 / 1200000, 3);
    expect(view.byClass).toHaveLength(2);
    expect(view.byClass[0]).toMatchObject({ className: 'Primary 4', present: 156, enrolled: 162 });
    expect(view.audit).toHaveLength(2);
    expect(view.audit[0]).toEqual({
      key: '8',
      action: 'Updated student record · Daniel Okello (P4A)',
      who: 'Mary N.',
      when: 'Oct 18, 10:24 AM',
    });
  });
});

describe('LiveSchoolHome sections', () => {
  beforeEach(() => {
    mockWorkspace.mockImplementation((mod: string) => {
      if (mod === 'attendance') return { data: { section: SAMPLE_SOURCES.attendance } };
      if (mod === 'ledger') return { data: { section: SAMPLE_SOURCES.ledger } };
      return { data: null };
    });
    mockSettings.mockReturnValue({ data: { log: SAMPLE_SOURCES.settingsLog } });
  });

  it('renders leadership stat tiles, class mastery bars and recent school audit log from API data', async () => {
    await render(
      <>
        <LiveSchoolHomeStats />
        <LiveSchoolHomeClassMastery />
        <LiveSchoolHomeAudit />
      </>,
    );
    expect(screen.getByText('Student attendance')).toBeTruthy();
    expect(screen.getAllByText('95%').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Teacher attendance')).toBeTruthy();
    expect(screen.getByText('98%')).toBeTruthy();
    expect(screen.getByText('Fee collection')).toBeTruthy();
    expect(screen.getByText('77%')).toBeTruthy();
    expect(screen.getByText('Class mastery & syllabus coverage')).toBeTruthy();
    expect(screen.getByText('Recent school audit log')).toBeTruthy();
    expect(screen.getByText('Updated student record · Daniel Okello (P4A)')).toBeTruthy();
  });
});
