import { render, screen } from '@testing-library/react-native';

import { schoolHomeFromApi, type SchoolHomeSources } from './school-home-data';
import { LiveSchoolHomeAudit } from './LiveSchoolHome';

const mockActivity = jest.fn();

jest.mock('@/features/school/settings/settings-api', () => ({
  useSchoolActivity: () => mockActivity(),
}));
jest.mock('@/lib/auth/auth-context', () => ({
  useMe: () => ({ data: { memberships: [{ institution_id: 1, institution_name: 'Kampala Hill School', role: 'headteacher', status: 'active' }] } }),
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
    mockActivity.mockReturnValue({
      data: { results: [{ id: 8, at: 'Oct 18, 10:24 AM', user: 'Mary N.', action: 'Updated student record', detail: 'Daniel Okello (P4A)' }] },
    });
  });

  it('renders the recent school audit log from the activity log', async () => {
    await render(<LiveSchoolHomeAudit />);
    expect(screen.getByText('Recent school audit log')).toBeTruthy();
    expect(screen.getByText('Updated student record · Daniel Okello (P4A)')).toBeTruthy();
  });
});
