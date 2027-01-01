import { render, screen } from '@testing-library/react-native';

import { schoolHomeFromApi, type SchoolHomeSources } from './school-home-data';
import { LiveSchoolHomeAudit } from './LiveSchoolHome';

const mockActivity = jest.fn();

jest.mock('@/features/school/settings/settings-api', () => ({
  useSchoolActivity: () => mockActivity(),
}));
jest.mock('@/lib/school/queries', () => ({ useAttendancePage: () => ({}), useClasses: () => ({}) }));
jest.mock('@/lib/curriculum/delivery-queries', () => ({ useSchoolDelivery: () => ({}) }));
jest.mock('@/lib/finance/queries', () => ({ useSummary: () => ({}) }));
jest.mock('@/lib/auth/auth-context', () => ({
  useMe: () => ({ data: { memberships: [{ institution_id: 1, institution_name: 'Kampala Hill School', role: 'headteacher', status: 'active' }] } }),
}));

const SOURCES: SchoolHomeSources = {
  attendance: {
    students: { present: 1181, late: 23, absent: 44, total: 1248 },
    teachers: { on_time: 80, late: 5, on_leave: 2, total: 87 },
    grades: [
      { grade: 'Primary 4', enrolled: 162, present: 156, late: 4, absent: 2 },
      { grade: 'Primary 5', enrolled: 148, present: 140, late: 6, absent: 2 },
    ],
  },
  delivery: { classes: [{ topics: { done: 30, of: 40 } }, { topics: { done: 4, of: 10 } }] },
  summary: { billed_minor: 1200000, collected_minor: 852000 },
  streams: 6,
  settingsLog: [
    { id: 8, when: 'Oct 18, 10:24 AM', user: 'Mary N.', action: 'Updated student record', detail: 'Daniel Okello (P4A)' },
    { id: 7, when: 'Oct 18, 09:15 AM', user: 'Peter O.', action: 'Created new class', detail: 'Primary 5B' },
  ],
};

describe('schoolHomeFromApi', () => {
  it('counts learners in today, late ones too, out of every learner', () => {
    expect(schoolHomeFromApi(SOURCES).studentAttendance).toBeCloseTo(1204 / 1248, 4);
  });

  it('counts teachers in today out of those not on approved leave', () => {
    expect(schoolHomeFromApi(SOURCES).teacherAttendance).toBeCloseTo(85 / 85, 4);
  });

  it('takes syllabus coverage from the topics taught across the school', () => {
    const view = schoolHomeFromApi(SOURCES);
    expect(view.syllabus).toEqual({ done: 34, of: 50 });
    expect(view.syllabusCoverage).toBeCloseTo(0.68, 4);
  });

  it('takes fee collection from what was billed and collected', () => {
    expect(schoolHomeFromApi(SOURCES).feeCollection).toBeCloseTo(0.71, 4);
  });

  it('leaves out a figure it has nothing to count from', () => {
    const view = schoolHomeFromApi({ attendance: null, delivery: { classes: [{ topics: { done: 0, of: 0 } }] }, summary: { billed_minor: 0, collected_minor: 0 }, streams: null, settingsLog: null });
    expect(view.studentAttendance).toBeNull();
    expect(view.teacherAttendance).toBeNull();
    expect(view.syllabusCoverage).toBeNull();
    expect(view.feeCollection).toBeNull();
  });

  it('has no attendance on a day when no register was taken and nobody came through the gate', () => {
    const quiet = {
      students: { present: 0, late: 0, absent: 0, total: 9 },
      teachers: { on_time: 0, late: 0, on_leave: 0, total: 5 },
      grades: [{ grade: 'Senior 1', enrolled: 9, present: 0, late: 0, absent: 0 }],
    };
    const view = schoolHomeFromApi({ ...SOURCES, attendance: quiet });
    expect([view.studentAttendance, view.teacherAttendance, view.byClass[0].attendance]).toEqual([null, null, null]);
  });

  it("lists each year group's attendance and the newest audit rows", () => {
    const view = schoolHomeFromApi(SOURCES);
    expect(view.byClass[0]).toEqual({ className: 'Primary 4', present: 160, enrolled: 162, attendance: 160 / 162 });
    expect(view.streams).toBe(6);
    expect(view.audit[0]).toEqual({ key: '8', action: 'Updated student record · Daniel Okello (P4A)', who: 'Mary N.', when: 'Oct 18, 10:24 AM' });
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
