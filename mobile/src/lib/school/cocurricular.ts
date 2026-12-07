/**
 * A school's co-curricular programme and the record its patrons keep (docs/curriculum-ncdc.md section 14, N8a), as
 * NCDC's 2024 guideline on the time between 2:55 and 4:30 pm sets them out. A school's headteacher, deputy and
 * director of studies run the programme from Admin › Academics; patrons keep their activities from Teach › Class
 * spaces. The record describes a learner in the guideline's words and never scores them.
 */
import type { components } from '@/lib/api/schema';

export type CoProgramme = components['schemas']['CoProgramme'];
export type CoActivity = components['schemas']['CoActivity'];
export type CoActivityInput = components['schemas']['CoActivityInput'];
export type CoKind = components['schemas']['CoKind'];
export type CoPatronActivity = components['schemas']['CoPatronActivity'];
export type CoDetail = components['schemas']['CoDetail'];
export type CoArea = CoDetail['areas'][number];
export type CoMember = CoDetail['members'][number];
export type CoRecord = components['schemas']['CoRecord'];
export type CoAreaWord = components['schemas']['CoAreaWord'];
export type CoTermRecord = components['schemas']['CoTermRecord'];
export type CoLearnerActivity = components['schemas']['CoLearnerActivity'];
export type CoLearnerView = components['schemas']['CoLearnerView'];
export type CoLearnerRecord = CoLearnerView['learners'][number];
export type CoUnrecorded = components['schemas']['CoUnrecorded'];

/** The longest comment a patron writes on a record (the API's limit). */
export const MAX_COMMENT = 600;
/** The longest meeting note (the API's limit). */
export const MAX_MEETING_NOTE = 500;

/** Each kind's name in a row or a heading. */
export const KIND_NAMES: Readonly<Record<CoKind, string>> = {
  self_study: 'Self-study',
  debate: 'Debate',
  project_work: 'Project work',
  club: 'Club',
  games_sports: 'Games and sports',
  community_work: 'Community work',
  field_visit: 'Field visit',
  guidance_counselling: 'Guidance and counselling',
};

const AREA_NAMES: Readonly<Record<string, string>> = {
  academic: 'Academic',
  service: 'Humanitarian and service',
  environment: 'Environment and sustainability',
  enterprise: 'Entrepreneurship and innovation',
  arts_media: 'Arts, culture and media',
  sports_wellness: 'Sports and wellness',
};

/** The days an activity may meet on; 1 is Monday, as the API keeps them. */
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

/** Community work and field visits keep a roster of turns (guideline pp. 9–11). */
export const keepsRoster = (kind: CoKind): boolean => kind === 'community_work' || kind === 'field_visit';

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "14:55" as "2:55 pm"; an empty time stays empty. */
export function clock12(hhmm: string): string {
  const m = CLOCK.exec(hhmm);
  if (!m) return hhmm;
  const h = Number(m[1]);
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h < 12 ? 'am' : 'pm'}`;
}

/** "2:55 – 4:30 pm" when both halves share am or pm, else each in full. */
function span(start: string, end: string): string {
  const a = clock12(start);
  const b = clock12(end);
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)} – ${b}` : `${a} – ${b}`;
}

/** When an activity meets: "Wednesdays, 2:55 – 4:30 pm", the time alone, or "No set time". */
export function meetsLine(a: Pick<CoActivity, 'meeting_day' | 'start_time' | 'end_time'>): string {
  if (!a.start_time || !a.end_time) return 'No set time';
  const day = a.meeting_day ? DAYS[a.meeting_day - 1] : undefined;
  return day ? `${day}s, ${span(a.start_time, a.end_time)}` : span(a.start_time, a.end_time);
}

/** "Club · Environment and sustainability", or the kind alone. */
export function kindLine(a: { kind: CoKind; club_area: string | null }): string {
  const area = a.club_area ? AREA_NAMES[a.club_area] : undefined;
  return area ? `${KIND_NAMES[a.kind]} · ${area}` : KIND_NAMES[a.kind];
}

/** "S1, S2", or "Every class" when it names none. */
export function classesLine(classes: readonly { name: string }[]): string {
  return classes.length ? classes.map((c) => c.name).join(', ') : 'Every class';
}

/** The Academics table's rows: #, activity, kind, classes, when it meets, patrons, members. */
export function programmeRows(p: CoProgramme): string[][] {
  return p.activities.map((a, i) => [String(i + 1), a.name, kindLine(a), classesLine(a.classes), meetsLine(a), a.patrons.map((x) => x.name).join(', '), String(a.members_count)]);
}

/** How many learners take part in nothing, so the school can follow the guideline's advice that every learner does. */
export function unplacedLine(p: CoProgramme): string {
  if (p.learners_count === 0) return 'The school has no learners yet.';
  const n = p.unplaced.length;
  if (n === 0) return 'Every learner belongs to at least one activity.';
  return `${n} of ${p.learners_count} learners ${n === 1 ? 'belongs' : 'belong'} to no activity yet.`;
}

/** The activities that meet on a timetable day (the timetable counts Monday as 0), in time order. */
export function activitiesOnDay(p: Pick<CoProgramme, 'activities'>, timetableDay: number): CoActivity[] {
  return p.activities.filter((a) => a.meeting_day === timetableDay + 1).sort((a, b) => a.start_time.localeCompare(b.start_time));
}

/** A form's activity: what the API takes, with the club's area as text (empty for other kinds). */
export interface ActivityDraft {
  kind: CoKind;
  club_area: string;
  name: string;
  description: string;
  meeting_day: number | null;
  start_time: string;
  end_time: string;
  class_level_ids: number[];
  patron_ids: number[];
}

/** A new activity: a club, meeting in the timetable's co-curricular block where the school keeps one. */
export function blankActivity(p: Pick<CoProgramme, 'block'>): ActivityDraft {
  return { kind: 'club', club_area: '', name: '', description: '', meeting_day: null, start_time: p.block?.start ?? '', end_time: p.block?.end ?? '', class_level_ids: [], patron_ids: [] };
}

/** An activity on the programme, to edit. */
export function draftOf(a: CoActivity): ActivityDraft {
  return {
    kind: a.kind,
    club_area: a.club_area ?? '',
    name: a.name,
    description: a.description,
    meeting_day: a.meeting_day,
    start_time: a.start_time,
    end_time: a.end_time,
    class_level_ids: a.classes.map((c) => c.id),
    patron_ids: a.patrons.map((x) => x.id),
  };
}

/** Why the programme form can't send an activity yet, or null. The API checks the same and more. */
export function activityProblem(d: ActivityDraft): string | null {
  if (!d.name.trim()) return 'Give the activity a name.';
  if (d.kind === 'club' && !d.club_area) return 'Choose the club’s area.';
  if (d.patron_ids.length === 0) return 'Choose at least one patron.';
  for (const t of [d.start_time, d.end_time]) if (t && !CLOCK.test(t)) return 'Give times as hours and minutes, such as 14:55.';
  if (d.meeting_day && !d.start_time && !d.end_time) return 'Give the time it meets on that day.';
  if (Boolean(d.start_time) !== Boolean(d.end_time) || (d.start_time && d.start_time >= d.end_time)) return 'The end time must come after the start.';
  return null;
}

/** The body the API takes for a draft. */
export function activityBody(d: ActivityDraft): CoActivityInput {
  return { ...d, name: d.name.trim(), description: d.description.trim(), club_area: d.kind === 'club' ? d.club_area : '' };
}

/** Why a record can't be saved yet, or null: each area but leadership takes one of its own words. */
export function recordProblem(areas: readonly CoArea[], words: Readonly<Record<string, string>>, comment: string): string | null {
  const missing = areas.find((a) => !a.optional && !a.options.some((o) => o.value === words[a.key]));
  if (missing) return `Describe ${missing.label.toLowerCase()}.`;
  if ([...comment.trim()].length > MAX_COMMENT) return `Keep the comment to ${MAX_COMMENT} characters.`;
  return null;
}

/** The words shown for a record's value in an area, or a dash where it was left out. */
export function wordFor(areas: readonly CoArea[], key: string, value: string | null | undefined): string {
  if (!value) return '—';
  return areas.find((a) => a.key === key)?.options.find((o) => o.value === value)?.label ?? value;
}

const RECORD_AREAS = ['attendance', 'participation', 'interest', 'teamwork', 'initiative', 'leadership', 'skills', 'conduct'] as const;

/** A stored record as the form's words, by area. */
export function wordsOf(r: CoRecord | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!r) return out;
  for (const k of RECORD_AREAS) {
    const v = r[k];
    if (v) out[k] = v;
  }
  return out;
}

/** Today in the device's own calendar, as the API takes a date ("2026-11-04"). */
export function todayISO(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar day from "2026-11-04", or null. */
function dayOf(iso: string): Date | null {
  const m = ISO_DATE.exec(iso);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) ? d : null;
}

/** "2026-11-04" as "Wed 4 Nov 2026"; anything else as it came. */
export function dateLine(iso: string): string {
  const d = dayOf(iso);
  return d ? `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : iso;
}

/** Why a typed date can't be sent, or null. */
export function dateProblem(iso: string): string | null {
  return dayOf(iso.trim()) ? null : 'Give the date as year, month and day, such as 2026-11-04.';
}

/** "Wed 4 Nov 2026 · 12 of 15 present". */
export function meetingLine(m: Pick<CoDetail['meetings'][number], 'date' | 'present_ids'>, members: readonly Pick<CoMember, 'id'>[]): string {
  return `${dateLine(m.date)} · ${m.present_ids.length} of ${members.length} present`;
}

/** How far the term's record has come: "8 of 15 members described this term". */
export function recordedLine(members: readonly Pick<CoMember, 'record'>[]): string {
  if (members.length === 0) return 'No members yet';
  return `${members.filter((m) => m.record).length} of ${members.length} members described this term`;
}

/** The learners whose name or class holds the search, at most `limit` of them; none for an empty search. */
export function matchLearners<L extends { name: string; class_name: string }>(pool: readonly L[], query: string, limit: number): L[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return pool.filter((l) => l.name.toLowerCase().includes(q) || l.class_name.toLowerCase().includes(q)).slice(0, limit);
}

/** "Patron: Sarah N." or "Patrons: A, B and C"; empty with none. */
export function patronsLine(patrons: readonly { name: string }[]): string {
  const names = patrons.map((p) => p.name);
  if (names.length === 0) return '';
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${names.length === 1 ? 'Patron' : 'Patrons'}: ${list}`;
}

/** A term's record in the guideline's words, area by area: "Attendance: Excellent · Teamwork: Outstanding". */
export function wordsLine(words: readonly CoAreaWord[]): string {
  return words.map((w) => `${w.label}: ${w.word}`).join(' · ');
}

/** What a learner, or a parent of one, reads before any patron has placed them in an activity (N8b). */
export function learnerEmptyLine({ canJoin, name, open }: { canJoin: boolean; name: string; open: number }): string {
  if (!canJoin) return `${name} belongs to no activity yet.`;
  return open > 0
    ? 'You belong to no activity yet. Join one open to your class below.'
    : 'You belong to no activity yet. Your school’s patrons add learners to their activities.';
}

/** Before a term's report cards are published: who has no co-curricular record, and how many are in no activity. */
export function unrecordedLine(u: CoUnrecorded): string | null {
  if (u.term_id === null) return null;
  const n = u.learners.length;
  if (n === 0) return 'Every learner with a report card this term has a co-curricular record.';
  const head = `${n} ${n === 1 ? 'learner' : 'learners'} with a report card ${n === 1 ? 'has' : 'have'} no co-curricular record this term`;
  const unplaced = u.learners.filter((l) => !l.placed).length;
  return unplaced > 0 ? `${head}; ${unplaced} of them ${unplaced === 1 ? 'belongs' : 'belong'} to no activity.` : `${head}.`;
}
