import { academicLeadership } from '@/mock/school-academics';

import { classDeliveryLine, counsellingLines, type Intelligence, intelligenceKpis, intelligenceNote, intelligenceRows, NOT_ASSESSED, programmeLine } from './leadership';

const row = (over: Partial<Intelligence['class_subject_breakdown'][number]>): Intelligence['class_subject_breakdown'][number] => ({
  class_name: 'S3',
  subject_name: 'Physics',
  enrolled_count: 30,
  assessed_count: 24,
  evidence_coverage_pct: 80,
  average_mastery_pct: 71.4,
  cohort_suppressed: false,
  active_interventions: 2,
  ...over,
});

const centre = (over: Partial<Intelligence>): Intelligence => ({
  institution_id: '1',
  analytics_pending: false,
  enrolled_learners: 40,
  learners_with_sufficient_evidence: 30,
  evidence_coverage_pct: 75,
  average_mastery_pct: 68.6,
  average_attendance_pct: 91.2,
  active_interventions: 4,
  interventions_showing_improvement: 1,
  class_subject_breakdown: [row({})],
  privacy_boundary: { independent_learners_excluded: 0, other_institution_learners_excluded: 0, min_cohort_size: 5 },
  ...over,
});

const value = (i: Intelligence, label: string) => intelligenceKpis(i).find((k) => k.label === label)?.value;

describe('the Academic Intelligence Centre', () => {
  test('says the figures Python worked out', () => {
    const i = centre({});
    expect(value(i, 'Learners')).toBe('40');
    expect(value(i, 'Evidence coverage')).toBe('30 of 40');
    expect(value(i, 'Average mastery')).toBe('69%');
    expect(value(i, 'Attendance')).toBe('91%');
    expect(value(i, 'Support plans')).toBe('4');
    expect(intelligenceRows(i)).toEqual([['S3', 'Physics', '30', '24 of 30', '71%', '2']]);
  });

  test('missing evidence is said, and is never a zero', () => {
    const i = centre({ learners_with_sufficient_evidence: 0, evidence_coverage_pct: 0, average_mastery_pct: null, average_attendance_pct: null, class_subject_breakdown: [row({ assessed_count: 0, average_mastery_pct: null })] });
    expect(value(i, 'Average mastery')).toBe(NOT_ASSESSED);
    expect(value(i, 'Attendance')).toBe('No register yet');
    expect(intelligenceRows(i)[0][4]).toBe(NOT_ASSESSED);
    expect(JSON.stringify([intelligenceKpis(i), intelligenceRows(i)])).not.toContain('0%');
  });

  test('a cohort under the minimum shows no average and says why', () => {
    const small = centre({ class_subject_breakdown: [row({ enrolled_count: 4, assessed_count: 4, average_mastery_pct: null, cohort_suppressed: true })] });
    expect(intelligenceRows(small)[0][4]).toBe('Fewer than 5 learners');
    const few = centre({ class_subject_breakdown: [row({ enrolled_count: 30, assessed_count: 3, average_mastery_pct: null, cohort_suppressed: true })] });
    expect(intelligenceRows(few)[0][4]).toBe('Fewer than 5 assessed');
  });

  test('without Python it shows no figure', () => {
    const i = centre({ analytics_pending: true, enrolled_learners: 12, average_mastery_pct: undefined, average_attendance_pct: undefined, learners_with_sufficient_evidence: undefined, class_subject_breakdown: [] });
    expect(intelligenceKpis(i)).toEqual([]);
    expect(intelligenceNote(i)).toContain('not answering');
  });

  test('the note says who is counted', () => {
    expect(intelligenceNote(centre({}))).toMatch(/independent Maple learners are never included/);
    expect(intelligenceNote(centre({}))).toMatch(/fewer than 5/);
  });
});

describe('the sample school, as the API answered', () => {
  test('its centre shows no mastery, since none of its learners has assessed evidence yet', () => {
    const i = academicLeadership.intelligence;
    expect(value(i, 'Learners')).toBe('32');
    expect(value(i, 'Average mastery')).toBe(NOT_ASSESSED);
    expect(value(i, 'Attendance')).toBe('84%');
    expect(intelligenceRows(i).map((r) => r[4])).toEqual(['Fewer than 5 learners', 'Fewer than 5 learners', 'Fewer than 5 learners', 'Fewer than 5 learners', NOT_ASSESSED, 'Fewer than 5 learners']);
  });

  test('a class’s delivery is one line', () => {
    const biology = academicLeadership.delivery.classes.find((c) => c.class.name === 'Biology');
    expect(biology && classDeliveryLine(biology)).toBe('S3 · Biology · Ms. Nambasa · 4 learners');
  });

  test('the programme and counselling say counts, never a learner', () => {
    expect(programmeLine(academicLeadership.programme)).toBe('50 of 50 learners belong to no activity yet.');
    const lines = counsellingLines(academicLeadership.counselling);
    expect(lines[0]).toBe('No sessions recorded in Term 3 2026 yet.');
    expect(lines.join(' ')).not.toMatch(/nameable/);
  });
});
