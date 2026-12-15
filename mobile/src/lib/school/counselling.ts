/**
 * Guidance and counselling for staff (docs/curriculum-ncdc.md section 14, N8c): the guide every member of staff reads,
 * the confidential record a counsellor keeps, which only its author can read, and the counts and due follow-ups a
 * school's headteacher, deputy and director of studies see. Nothing here reaches a learner, a parent, a report, the
 * School Network or any AI.
 */
import type { components } from '@/lib/api/schema';

import { dateLine, dateProblem } from './cocurricular';

export type CounselGuide = components['schemas']['CounselGuide'];
export type CounselMine = components['schemas']['CounselMine'];
export type CounselSession = components['schemas']['CounselSession'];
export type CounselSessionInput = components['schemas']['CounselSessionInput'];
export type CounselSessionChange = components['schemas']['CounselSessionChange'];
export type CounselSummary = components['schemas']['CounselSummary'];
export type CounselArea = components['schemas']['CounselArea'];
export type CounselStyle = components['schemas']['CounselStyle'];
export type CounselFollowUp = CounselSummary['follow_ups'][number];

/** The API's limits. */
export const MAX_NOTES = 4000;
export const MAX_PLAN = 1000;
export const MAX_REFERRAL = 500;

/** The guideline's three areas, in a row or a chip. */
export const AREA_NAMES: Readonly<Record<CounselArea, string>> = { academic: 'Academic', career: 'Career', psychosocial: 'Psychosocial' };
export const STYLE_NAMES: Readonly<Record<CounselStyle, string>> = { individual: 'Individual', group: 'Group' };

/** How many learners a session row names before it counts the rest. */
const NAMED_LEARNERS = 2;

/** "Wed 4 Nov 2026 · Individual · Psychosocial · Amina K." */
export function sessionLine(s: Pick<CounselSession, 'held_on' | 'style' | 'area' | 'learners'>): string {
  const names = s.learners.map((l) => l.name);
  const who = names.length > NAMED_LEARNERS ? `${names.slice(0, NAMED_LEARNERS).join(', ')} and ${names.length - NAMED_LEARNERS} more` : names.join(' and ');
  return `${dateLine(s.held_on)} · ${STYLE_NAMES[s.style]} · ${AREA_NAMES[s.area]} · ${who}`;
}

/** When the counsellor follows the session up, and whether that day has passed. */
export function followUpLine(s: Pick<CounselSession, 'follow_up_on' | 'closed_at'>, today: string): { text: string; late: boolean } {
  if (s.closed_at) return { text: 'Closed', late: false };
  if (!s.follow_up_on) return { text: 'No follow-up set', late: false };
  return s.follow_up_on < today
    ? { text: `Follow-up was due ${dateLine(s.follow_up_on)}`, late: true }
    : { text: `Follow up on ${dateLine(s.follow_up_on)}`, late: false };
}

/** What the record-a-session form holds. */
export interface SessionDraft {
  schoolId: number;
  heldOn: string;
  style: CounselStyle;
  area: CounselArea;
  learnerIds: number[];
  notesAgreed: boolean;
  notes: string;
  plan: string;
  referral: string;
  followUpOn: string;
}

export function blankSession(schoolId: number, today: string): SessionDraft {
  return { schoolId, heldOn: today, style: 'individual', area: 'academic', learnerIds: [], notesAgreed: false, notes: '', plan: '', referral: '', followUpOn: '' };
}

/** Why the session can't be recorded yet, said as the API would, or null. */
export function sessionProblem(d: SessionDraft): string | null {
  const day = dateProblem(d.heldOn);
  if (day) return day;
  if (d.learnerIds.length === 0) return 'Choose the learner, or learners, the session was with.';
  if (d.style === 'individual' && d.learnerIds.length !== 1) return 'An individual session is with one learner.';
  if (d.style === 'group' && d.learnerIds.length < 2) return 'A group session is with two or more learners.';
  if (d.notes.trim() && !d.notesAgreed) return 'Keep notes only when the learner agreed to them.';
  if (d.notes.length > MAX_NOTES) return `Keep the notes under ${MAX_NOTES} characters.`;
  return changeProblem(d.plan, d.referral, d.followUpOn, d.heldOn);
}

/** Why a plan, referral or follow-up can't be kept, or null. */
export function changeProblem(plan: string, referral: string, followUpOn: string, heldOn: string): string | null {
  if (plan.length > MAX_PLAN) return `Keep the plan under ${MAX_PLAN} characters.`;
  if (referral.length > MAX_REFERRAL) return `Keep the referral under ${MAX_REFERRAL} characters.`;
  if (!followUpOn.trim()) return null;
  const day = dateProblem(followUpOn);
  if (day) return day;
  return followUpOn.trim() < heldOn ? "The follow-up can't be before the session." : null;
}

/** The body the API takes; notes the learner did not agree to are never sent. */
export function sessionBody(d: SessionDraft): CounselSessionInput {
  return {
    school_id: d.schoolId,
    held_on: d.heldOn.trim(),
    style: d.style,
    area: d.area,
    learner_ids: d.learnerIds,
    notes_agreed: d.notesAgreed,
    notes: d.notesAgreed ? d.notes.trim() : '',
    plan: d.plan.trim(),
    referral: d.referral.trim(),
    follow_up_on: d.followUpOn.trim() || null,
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "12 sessions in Term 3: 8 individual, 4 group · 5 academic, 3 career, 4 psychosocial · 2 referred": counts only. */
export function summaryLine(s: CounselSummary): string {
  const when = s.term ? `in ${s.term.name}` : 'so far';
  if (s.sessions === 0) return s.term ? `No sessions recorded in ${s.term.name} yet.` : 'No sessions recorded yet.';
  const referred = s.referred === 0 ? 'none referred' : `${s.referred} referred`;
  return `${plural(s.sessions, 'session')} ${when}: ${s.individual} individual, ${s.group} group · ${s.academic} academic, ${s.career} career, ${s.psychosocial} psychosocial · ${referred}`;
}

/** "Grace A. · 2 follow-ups overdue since Mon 2 Nov 2026": by counsellor and day, never with whom. */
export function dueLine(f: CounselFollowUp): string {
  return `${f.counsellor} · ${plural(f.sessions, 'follow-up')} ${f.overdue ? 'overdue since' : 'due'} ${dateLine(f.due_on)}`;
}

/** The Academics table's rows: each counsellor, how they counsel, and their follow-ups due. */
export function counsellorRows(s: CounselSummary): string[][] {
  return s.counsellors.map((c, i) => {
    const due = s.follow_ups.filter((f) => f.counsellor === c.name).reduce((n, f) => n + f.sessions, 0);
    return [String(i + 1), c.name, c.by_role ? 'Counsellor' : 'Named by the school', String(due)];
  });
}
