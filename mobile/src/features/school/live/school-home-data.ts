/**
 * Maps live School Admin Go API payloads (`attendance`, `ledger`, `settings`) onto the
 * leadership KPIs, class mastery progress bars, and recent audit log shown on School Admin Home (`/`).
 */

export interface SchoolHomeClassRow {
  className: string;
  present: number;
  enrolled: number;
  attendance: number;
}

export interface SchoolHomeAuditRow {
  key: string;
  action: string;
  who: string;
  when: string;
}

export interface SchoolHomeView {
  studentAttendance: number | null;
  teacherAttendance: number | null;
  syllabusCoverage: number | null;
  feeCollection: number | null;
  classCount: number;
  byClass: SchoolHomeClassRow[];
  audit: SchoolHomeAuditRow[];
}

export interface SchoolHomeSources {
  attendance?: {
    stats?: readonly { label?: string; value?: string; sub?: string; short?: string }[];
    byClass?: readonly { grade?: string; enrolled?: number; present?: number; rate?: string }[];
  } | null;
  ledger?: {
    totals?: { fees?: number; paid?: number; outstanding?: number };
  } | null;
  settingsLog?: readonly {
    id?: number | string;
    when?: string;
    user?: string;
    action?: string;
    detail?: string;
  }[] | null;
}

function parsePercent(text?: string): number | null {
  if (!text) return null;
  const m = /(\d+(?:\.\d+)?)\s*%/.exec(text);
  if (!m) return null;
  const v = Number(m[1]);
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v / 100)) : null;
}

export function schoolHomeFromApi(src: SchoolHomeSources): SchoolHomeView {
  const stats = src.attendance?.stats ?? [];
  const studentStat = stats.find((s) => (s.label ?? '').toLowerCase().includes('student'));
  const teacherStat = stats.find((s) => (s.label ?? '').toLowerCase().includes('teacher'));
  const studentAttendance = parsePercent(studentStat?.sub ?? studentStat?.short ?? studentStat?.value);
  const teacherAttendance = parsePercent(teacherStat?.sub ?? teacherStat?.short ?? teacherStat?.value);

  const byClass: SchoolHomeClassRow[] = (src.attendance?.byClass ?? [])
    .filter((c) => Boolean(c.grade))
    .map((c) => {
      const enrolled = Number(c.enrolled ?? 0);
      const present = Number(c.present ?? 0);
      const parsed = parsePercent(c.rate);
      const attendance = parsed ?? (enrolled > 0 ? present / enrolled : 0);
      return { className: String(c.grade), present, enrolled, attendance };
    });

  const syllabusCoverage =
    byClass.length > 0 ? byClass.reduce((sum, c) => sum + c.attendance, 0) / byClass.length : studentAttendance;

  const fees = Number(src.ledger?.totals?.fees ?? 0);
  const paid = Number(src.ledger?.totals?.paid ?? 0);
  const feeCollection = fees > 0 ? Math.max(0, Math.min(1, paid / fees)) : null;

  const audit: SchoolHomeAuditRow[] = (src.settingsLog ?? []).slice(0, 6).map((item, idx) => {
    const title = [item.action, item.detail].filter(Boolean).join(' · ');
    return {
      key: String(item.id ?? `${item.when ?? ''}-${idx}`),
      action: title || 'Activity recorded',
      who: item.user || 'School staff',
      when: item.when || '',
    };
  });

  return {
    studentAttendance,
    teacherAttendance,
    syllabusCoverage,
    feeCollection,
    classCount: byClass.length,
    byClass,
    audit,
  };
}
