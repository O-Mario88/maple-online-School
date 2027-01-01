/**
 * The school dashboard's (`/`) leadership figures from the Go API: today's register (GET
 * /api/v1/schools/{school}/attendance/), the curriculum taught (GET /api/v1/curriculum/schools/{school}/delivery/),
 * the fees billed and collected (the finance summary) and the activity log (School admin › Settings).
 */

export interface SchoolHomeClassRow {
  className: string;
  present: number;
  enrolled: number;
  /** Null when no register was taken. */
  attendance: number | null;
}

export interface SchoolHomeAuditRow {
  key: string;
  action: string;
  who: string;
  when: string;
}

export interface SchoolHomeView {
  /** Learners in today, late ones too, out of every learner. */
  studentAttendance: number | null;
  /** Teachers in today out of those not on approved leave. */
  teacherAttendance: number | null;
  /** Topics taught out of the topics the school's classes follow. */
  syllabus: { done: number; of: number };
  syllabusCoverage: number | null;
  feeCollection: number | null;
  /** The school's classes (streams), or null before they load. */
  streams: number | null;
  byClass: SchoolHomeClassRow[];
  audit: SchoolHomeAuditRow[];
}

type Count = { done: number; of: number };

export interface SchoolHomeSources {
  attendance: {
    students: { present: number; late: number; absent: number; total: number };
    teachers: { on_time: number; late: number; on_leave: number; total: number };
    grades: readonly { grade: string; enrolled: number; present: number; late: number; absent: number }[];
  } | null;
  delivery: { classes: readonly { topics: Count }[] } | null;
  summary: { billed_minor: number; collected_minor: number } | null;
  streams: number | null;
  settingsLog: readonly { id?: number | string; when?: string; user?: string; action?: string; detail?: string }[] | null;
}

const AUDIT_ROWS = 6;

const share = (part: number, whole: number): number | null => (whole > 0 ? Math.max(0, Math.min(1, part / whole)) : null);

/** A day with no register taken has no attendance: it isn't 0%. */
const attended = (r: { present: number; late: number; absent: number }, whole: number) => (r.present + r.late + r.absent > 0 ? share(r.present + r.late, whole) : null);

export function schoolHomeFromApi(src: SchoolHomeSources): SchoolHomeView {
  const a = src.attendance;
  const studentAttendance = a ? attended(a.students, a.students.total) : null;
  const teacherAttendance = a && a.teachers.on_time + a.teachers.late > 0 ? share(a.teachers.on_time + a.teachers.late, a.teachers.total - a.teachers.on_leave) : null;

  const syllabus = (src.delivery?.classes ?? []).reduce<Count>((sum, c) => ({ done: sum.done + c.topics.done, of: sum.of + c.topics.of }), { done: 0, of: 0 });
  const feeCollection = src.summary ? share(src.summary.collected_minor, src.summary.billed_minor) : null;

  const byClass = (a?.grades ?? []).map((g) => {
    const present = g.present + g.late;
    return { className: g.grade, present, enrolled: g.enrolled, attendance: attended(g, g.enrolled) };
  });

  const audit = (src.settingsLog ?? []).slice(0, AUDIT_ROWS).map((item, idx) => ({
    key: String(item.id ?? `${item.when ?? ''}-${idx}`),
    action: [item.action, item.detail].filter(Boolean).join(' · ') || 'Activity recorded',
    who: item.user || 'School staff',
    when: item.when || '',
  }));

  return {
    studentAttendance,
    teacherAttendance,
    syllabus,
    syllabusCoverage: share(syllabus.done, syllabus.of),
    feeCollection,
    streams: src.streams,
    byClass,
    audit,
  };
}
