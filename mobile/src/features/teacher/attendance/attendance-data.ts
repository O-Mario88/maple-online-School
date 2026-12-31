/**
 * The post-class register (GET /api/v1/teacher/attendance/) drawn as the approved design's register: its tiles with
 * their share of the class, each learner's row with East Africa Time clock times, and the recording's chapters. The
 * design's own sample (mock/teacher-attendance) has the same shape, so the design component draws either.
 */
import type { Picture } from '@/components/picture';
import { Maple } from '@/constants/maple';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';
import type { TeacherDest } from '@/lib/teacher-home';
import type { AttendanceStatusKey, EngagementLevelKey } from '@/mock/teacher-attendance';

type ClassRegister = components['schemas']['ClassRegister'];
type ApiRow = components['schemas']['ClassRegisterRow'];
export type RegisterStatus = components['schemas']['RegisterStatus'];
export type RegisterChange = components['schemas']['ClassRegisterChanges']['changes'][number];

/** One learner as the design's register draws them; studentId is theirs on the API. */
export interface RegisterRowView {
  id: string;
  studentId?: number;
  num: number;
  name: string;
  cohort: string;
  photo?: Picture;
  status: AttendanceStatusKey;
  engagementLevel: EngagementLevelKey;
  engagementPct: number | null;
  joinTime: string;
  leaveTime: string;
  duration: string;
  reasonCode?: string;
  overrideNotes?: string;
}

export interface RegisterChapterView {
  id: string;
  timestamp: string;
  title: string;
  duration: string;
  thumb?: Picture;
  /** Where the chapter starts in the recording, in seconds. */
  startsAt?: number;
}

/** A tile above the register. */
export interface RegisterKpi {
  id: string;
  value: string;
  label: string;
  icon: IconName | null;
  color: string;
  bg: string;
}

export interface RegisterNavItem {
  label: string;
  icon: IconName;
  go: TeacherDest;
}

/** What a class left besides its register: its questions with their answers, what was shared, and changes made by hand. */
export interface ReviewView {
  questions: readonly {
    kind: 'vote' | 'compare' | 'exit';
    question: string;
    open: boolean;
    answered: number;
    /** How many were right; null while it is open, or when no option was marked right. */
    right: number | null;
    answers: readonly { learner: string; name: string; answer: string }[];
  }[];
  resources: readonly { title: string; kind: string }[];
  changes: readonly { learner: string; from: string; to: string; reason: string; notes: string; by: string; when: string }[];
}

/** The register the design draws, from its sample or from the API. */
export interface RegisterView {
  course: string;
  topic: string;
  courseThumb?: Picture;
  videoThumb?: Picture;
  dateLabel: string;
  timeLabel: string;
  sideNav: readonly RegisterNavItem[];
  kpis: readonly RegisterKpi[];
  students: RegisterRowView[];
  chapters: RegisterChapterView[];
  reasonCodes: string[];
  /** Learners in the class; the sample lists fewer than it counts. */
  total?: number;
  completed?: boolean;
  /** The class is over; it is completed only once its recording is posted. */
  ended?: boolean;
  /** The sample's own; a real page reads it from the API as it opens a panel. */
  review?: ReviewView;
  recordingUrl?: string;
  recordingLength?: string;
}

export const STATUS_LABELS: Readonly<Record<RegisterStatus, AttendanceStatusKey>> = {
  present_engaged: 'Present Engaged',
  present_passive: 'Present Passive',
  partial: 'Partial',
  late: 'Late',
  absent: 'Absent',
  excused: 'Excused',
};

const STATUS_KEYS = Object.fromEntries(Object.entries(STATUS_LABELS).map(([k, v]) => [v, k])) as Record<AttendanceStatusKey, RegisterStatus>;

const nav = (label: string, icon: IconName, go: TeacherDest = '/teach/attendance' as TeacherDest): RegisterNavItem => ({ label, icon, go });

/** The design's side menu: each part of a class's review, and its learners in Class Spaces. */
export const REGISTER_SIDE_NAV: readonly RegisterNavItem[] = [
  nav('Class Overview', 'chart'),
  nav('Attendance & Engagement', 'people'),
  nav('Recording & Chapters', 'video'),
  nav('Student Feedback', 'chat'),
  nav('Quiz Results', 'clipboard'),
  nav('Chat & Questions', 'chat'),
  nav('Resources Shared', 'book'),
  nav('Class Analytics', 'chart'),
  nav('Manage Students', 'people', '/teach/class-spaces' as TeacherDest),
  nav('Session Settings', 'settings'),
];

/** East Africa Time is three hours ahead of UTC all year. */
const EAT_MS = 3 * 60 * 60 * 1000;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const eat = (iso: string) => new Date(Date.parse(iso) + EAT_MS);

function dayLabel(iso: string): string {
  const d = eat(iso);
  return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function clock12(iso: string): string {
  const d = eat(iso);
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${pad(d.getUTCMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
}

function clock24(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = eat(iso);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** "1h 01m", or "38m" under an hour. */
export function durationLabel(minutes: number): string {
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${pad(minutes % 60)}m`;
}

/** High from 70%, Medium from 40%, Low below it, None when the room reported none. */
export function engagementLevel(pct: number | null | undefined): EngagementLevelKey {
  if (pct == null) return 'None';
  if (pct >= 70) return 'High';
  if (pct >= 40) return 'Medium';
  return 'Low';
}

/** "50:10" for a chapter's start, "2:15" for its length, "1:00:00" from an hour. */
function stamp(seconds: number, padMinutes: boolean): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const sec = seconds % 60;
  if (h > 0) return `${h}:${pad(m)}:${pad(sec)}`;
  return `${padMinutes ? pad(m) : m}:${pad(sec)}`;
}

const share = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

function kpisOf(c: ClassRegister['counts']): RegisterKpi[] {
  const tile = (id: string, n: number, label: string, icon: IconName | null, color: string, bg: string): RegisterKpi => ({
    id,
    value: String(n),
    label: id === 'total' ? label : `${label} (${share(n, c.total)}%)`,
    icon,
    color,
    bg,
  });
  return [
    tile('total', c.total, 'Total Students', null, Maple.navy, Maple.blueSoft),
    tile('present', c.present, 'Present', 'people', Maple.successText, Maple.successSoft),
    tile('engaged', c.engaged, 'Engaged', 'chart', Maple.blue, Maple.blueSelected),
    tile('partial', c.partial, 'Partial', 'clock', Maple.warning, Maple.warningSoft),
    tile('absent', c.absent, 'Absent', 'person', Maple.error, Maple.errorSoft),
    tile('late', c.late, 'Late', 'clock', Maple.blue, Maple.blueSelected),
    tile('excused', c.excused, 'Excused', 'flag', Maple.body, Maple.blueSoft),
  ];
}

function rowOf(r: ApiRow, i: number, base: string): RegisterRowView {
  return {
    id: String(r.id),
    studentId: r.id,
    num: i + 1,
    name: r.name,
    cohort: r.cohort,
    photo: r.avatar_url ? { uri: base + r.avatar_url } : undefined,
    status: STATUS_LABELS[r.status],
    engagementLevel: engagementLevel(r.engagement_pct),
    engagementPct: r.engagement_pct ?? null,
    joinTime: clock24(r.joined_at),
    leaveTime: clock24(r.left_at),
    duration: durationLabel(r.minutes),
    reasonCode: r.reason_code || undefined,
    overrideNotes: r.notes || undefined,
  };
}

/** Where the class stands, as the page's pill says it. */
export function sessionLabel(r: Pick<RegisterView, 'completed' | 'ended'>): string {
  if (r.completed) return 'Session Completed';
  return r.ended ? 'Session Ended' : 'Session In Progress';
}

/** When the class ran: one time where it was ended in the minute it started. */
function timesOf(startsAt: string, endsAt: string): string {
  const [from, to] = [clock12(startsAt), clock12(endsAt)];
  return from === to ? from : `${from} – ${to}`;
}

/** The register for the design; base is the API's address, which its pictures' paths are on. */
export function registerFromApi(api: ClassRegister, base: string, now = new Date()): RegisterView {
  const s = api.session;
  const picture = (path: string | undefined) => (path ? { uri: base + path } : undefined);
  const poster = picture(s?.recording?.poster_url);
  return {
    course: s?.course ?? '',
    topic: s?.topic ?? '',
    courseThumb: picture(s?.cover_url),
    videoThumb: poster,
    dateLabel: s ? dayLabel(s.starts_at) : '',
    timeLabel: s ? timesOf(s.starts_at, s.ends_at) : '',
    sideNav: REGISTER_SIDE_NAV,
    kpis: kpisOf(api.counts),
    students: api.students.map((r, i) => rowOf(r, i, base)),
    chapters: (s?.recording?.chapters ?? []).map((c, i) => ({
      id: `ch-${i}`,
      timestamp: stamp(c.starts_at_seconds, true),
      startsAt: c.starts_at_seconds,
      title: c.title,
      duration: stamp(c.seconds, false),
      thumb: poster,
    })),
    reasonCodes: api.reason_codes,
    total: api.students.length,
    completed: s?.status === 'completed',
    ended: s != null && new Date(s.ends_at) <= now,
    recordingUrl: s?.recording?.url,
    recordingLength: s?.recording ? stamp(s.recording.seconds, false) : undefined,
  };
}

const statusWord = (key: string): string => STATUS_LABELS[key as RegisterStatus] ?? '';

export function reviewFromApi(api: components['schemas']['ClassReview']): ReviewView {
  return {
    questions: api.questions.map((q) => ({ ...q, answers: q.answers.map((a) => ({ ...a, learner: String(a.learner) })) })),
    resources: api.resources,
    changes: api.changes.map((c) => ({ ...c, from: statusWord(c.from), to: statusWord(c.to), when: `${dayLabel(c.at)}, ${clock12(c.at)}` })),
  };
}

/** A row's status, reason and notes as the API takes a change. */
export function registerChange(row: Pick<RegisterRowView, 'studentId' | 'status' | 'reasonCode' | 'overrideNotes'>): RegisterChange {
  return {
    student: row.studentId ?? 0,
    status: STATUS_KEYS[row.status],
    reason_code: row.reasonCode ?? '',
    notes: (row.overrideNotes ?? '').trim(),
  };
}
