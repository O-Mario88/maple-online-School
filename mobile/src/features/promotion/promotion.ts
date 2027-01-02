/** Class promotion in words: what each figure, recommendation and decision is called, on the staff's and family's pages. */
import { levelLabel } from '@/features/learner/subjects/subject-library';
import type { components } from '@/lib/api/schema';
import { dayMonthYear } from '@/lib/format/dates';
import { countOf } from '@/lib/plural';

type Schemas = components['schemas'];
export type Kind = Schemas['PromotionDecisionKind'];
export type Targets = Schemas['PromotionTargets'];
export type Review = Schemas['PromotionReview'];
export type ReviewLearner = Schemas['PromotionLearner'];
export type ClassReview = Schemas['PromotionClassReview'];
export type Overview = Schemas['PromotionOverview'];
export type Rules = Schemas['PromotionRules'];
export type RulesInput = Schemas['PromotionRulesInput'];
export type LaterChecks = components['schemas']['LaterChecks'];
export type Work = Schemas['PromotionWork'];
export type Standing = Schemas['PromotionStanding'];
export type Decision = NonNullable<Standing['decision']>;
export type ParentRequest = Schemas['PromotionRequest'];
type Count = Schemas['PromotionCount'];
type SubjectMark = Schemas['PromotionSubject'];
type Evidence = Pick<Standing, 'average' | 'outcomes' | 'compulsory' | 'critical' | 'projects' | 'assessments'>;

const RECOMMENDS: Readonly<Record<Kind, string>> = {
  promote: 'Promote',
  promote_enrichment: 'Promote with enrichment',
  promote_support: 'Promote with support',
  conditional: 'Promote on a condition',
  remedial: 'Remedial assessment first',
  academic_review: 'Academic review first',
  insufficient: 'Waiting for marks',
  repeat: 'Repeat recommended',
};

const ORDER: readonly Kind[] = ['promote', 'promote_enrichment', 'promote_support', 'conditional', 'remedial', 'academic_review', 'insufficient', 'repeat'];

/** "Senior 2 East" from S2 East, as families and teachers say a class. */
export const className = (name: string): string => name.trim().replace(/^[PS]\d{1,2}(?=\s|$)/, levelLabel);

const isKind = (k: string): k is Kind => k in RECOMMENDS;

/** What a class teacher recommends, in words; '' for nothing yet. */
export const recommendWords = (k: string): string => (isKind(k) ? RECOMMENDS[k] : '');
export const RECOMMEND_OPTIONS = ORDER.map((key) => ({ key, label: RECOMMENDS[key] }));

const DECIDED: Readonly<Record<Exclude<Kind, 'repeat'>, string>> = {
  promote: 'Promoted',
  promote_enrichment: 'Promoted with enrichment',
  promote_support: 'Promoted with support',
  conditional: 'Conditionally promoted',
  remedial: 'Remedial assessment first',
  academic_review: 'Academic review first',
  insufficient: 'Waiting for marks',
};

/** What the Headteacher decides, in words; a learner who repeats does so in the class named. */
export const decidedWords = (k: Kind, level: string): string => (k === 'repeat' ? `Repeat ${levelLabel(level)}` : DECIDED[k]);
export const decisionOptions = (level: string) => ORDER.map((key) => ({ key, label: decidedWords(key, level) }));

/** Where a decision takes a learner: up, in the same class, or still to be decided. */
export function goes(k: Kind): 'up' | 'stay' | 'wait' {
  if (k === 'repeat') return 'stay';
  return k === 'remedial' || k === 'academic_review' || k === 'insufficient' ? 'wait' : 'up';
}

/** A decision that comes with something to meet, by a day. */
export const hasCondition = (k: string): boolean => k === 'conditional' || k === 'remedial';

/** Half goes up, as report cards show a mark. */
export const percent = (n: number): string => `${Math.round(n)}%`;
export const averageWords = (n: number | null): string => (n === null ? 'Not yet' : percent(n));
export const share = (c: Count): string => (c.of === 0 ? '—' : `${Math.floor((c.met / c.of) * 100)}%`);
export const ofWords = (c: Count): string => `${c.met} of ${c.of}`;

const reaches = (s: SubjectMark, target: number) => s.mark !== null && Math.round(s.mark) >= target;
export const subjectsMet = (e: Evidence, t: Targets): Count => ({ met: e.compulsory.filter((s) => reaches(s, t.compulsory)).length, of: e.compulsory.length });
export const workDone = (e: Evidence): Count => ({ met: e.projects.met + e.assessments.met, of: e.projects.of + e.assessments.of });
/** With no outcome assessed yet nobody knows which skills are missing, so that is what it says. */
export const criticalWords = (e: Evidence): string => (e.outcomes.of === 0 ? 'Not known' : e.critical.length === 0 ? 'None' : String(e.critical.length));

/** Projects and assessments done, of those set. */
export const workWordsOf = (e: Evidence): string => (workDone(e).of === 0 ? 'None set' : ofWords(workDone(e)));

/** A learner's year in one line, for a phone: what was never set or assessed is left out. */
export function yearLine(e: Evidence, t: Targets): string {
  return [
    e.average === null ? 'No average yet' : `Average ${percent(e.average)}`,
    e.outcomes.of > 0 ? `${share(e.outcomes)} of outcomes met` : '',
    `${ofWords(subjectsMet(e, t))} compulsory subjects`,
    e.critical.length ? `${countOf(e.critical.length, 'critical skill')} still to show` : '',
    workDone(e).of > 0 ? `${ofWords(workDone(e))} projects and assessments done` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export type Tone = 'good' | 'warning' | 'bad' | 'quiet' | 'info';
/** The readiness pill's colour, by the average alone; what it means is in its word. */
export function readinessTone(average: number | null): Tone {
  if (average === null) return 'quiet';
  const a = Math.round(average);
  return a >= 60 ? 'good' : a >= 40 ? 'warning' : 'bad';
}

const listed = (words: readonly string[]): string => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);
const first = (name: string): string => name.trim().split(/\s+/)[0] || name;

/** The learner's figures against the targets, a sentence for each thing that stands between them and the next class. */
export function whyWords(x: ReviewLearner, t: Targets): string {
  const unmarked = x.compulsory.filter((s) => s.mark === null).map((s) => s.name);
  const out: string[] = [];
  if (x.average !== null && Math.round(x.average) < t.average) out.push(`The year’s average is ${percent(x.average)}, below the ${t.average}% target.`);
  if (unmarked.length) out.push(`${listed(unmarked)} ${unmarked.length === 1 ? 'has' : 'have'} no mark yet, which is not counted as zero.`);
  if (x.below.length) out.push(`${listed(x.below.map((s) => `${s.name} is at ${percent(s.mark ?? 0)}`))}, below the ${t.compulsory}% each subject needs.`);
  if (x.outcomes.of > 0 && (x.outcomes.met / x.outcomes.of) * 100 < t.outcomes) out.push(`${share(x.outcomes)} of the outcomes assessed are met. The target is ${t.outcomes}%.`);
  const left = workDone(x).of - workDone(x).met;
  if (left > 0) out.push(`${countOf(left, 'required project or assessment', 'required projects or assessments')} not done yet.`);
  if (x.critical.length) out.push(`Still to show: ${listed(x.critical.slice(0, 3))}${x.critical.length > 3 ? ` and ${x.critical.length - 3} more` : ''}.`);
  return out.length ? out.join(' ') : `${first(x.name)} met every target.`;
}

/** What the teacher recommends next year, as the heading over why. */
const WHY: Readonly<Record<Kind, string>> = {
  promote: 'why promote?',
  promote_enrichment: 'why enrichment?',
  promote_support: 'why support?',
  conditional: 'why a condition?',
  remedial: 'why a remedial assessment?',
  academic_review: 'why a review?',
  insufficient: 'what is missing?',
  repeat: 'why repeat?',
};
export const whyTitle = (name: string, k: Kind): string => `${name}: ${WHY[k]}`;

export const firstName = (name: string): string => name.trim().split(/\s+/)[0] || name;

/** The year's average as a family reads it, beside the target where it falls short. */
export const averageLine = (s: Pick<Standing, 'average' | 'targets'>): string => (s.average !== null && Math.round(s.average) < s.targets.average ? `${averageWords(s.average)}, target ${s.targets.average}%` : averageWords(s.average));

/** The subjects with study planned: those that hold the average down, or every one with study where none does. */
export function supportSubjects(s: Standing): readonly string[] {
  const planned = [...new Set(s.work.map((w) => w.subject))];
  const low = planned.filter((name) => s.compulsory.some((c) => c.name === name && c.mark !== null && Math.round(c.mark) < s.targets.average));
  return low.length ? low : planned;
}

/** "Ratios: 10 questions", or the work alone where it is about the whole subject. */
export const workLine = (w: Work): string => (w.topic && w.topic !== w.subject ? `${w.topic}: ${w.title}` : w.title);

/** The work of each subject together, weakest first, with the learner's mark in it: "Physics 31%". */
export function workBySubject(work: readonly Work[], marks: readonly SubjectMark[]): { subject: string; work: readonly Work[] }[] {
  const subjects = [...new Set(work.map((w) => w.subject))];
  return subjects.map((name) => {
    const all = work.filter((w) => w.subject === name);
    const mark = marks.find((m) => m.subject_id === all[0].subject_id)?.mark ?? null;
    return { subject: mark === null ? name : `${name} ${percent(mark)}`, work: all };
  });
}

/** "Class teacher recommended 28 Nov 2026 · Director of Studies agreed 1 Dec 2026", or what the class still waits for. */
export function reviewLine(r: ClassReview): string {
  if (r.status === 'approved') return `${className(r.class)} · Every learner is decided`;
  if (r.status === 'draft') return `${className(r.class)} · Waiting for the class teacher’s recommendations`;
  if (r.status === 'returned') return `${className(r.class)} · Sent back to the class teacher`;
  const sent = r.sent_at ? `Class teacher recommended ${dayMonthYear(r.sent_at)}` : 'Class teacher recommended';
  if (r.status === 'sent') return `${className(r.class)} · ${sent} · Waiting for the Director of Studies`;
  return `${className(r.class)} · ${sent} · Director of Studies agreed${r.agreed_at ? ` ${dayMonthYear(r.agreed_at)}` : ''}`;
}

export interface Measure {
  readonly label: string;
  readonly now: string;
  readonly target: string;
  /** Null while nothing says either way. */
  readonly met: boolean | null;
}

/** So far, now and the target, a line for each figure. What there is none of has no line. */
export function measures(s: Standing): Measure[] {
  const t = s.targets;
  const subjects = subjectsMet(s, t);
  const all = (label: string, c: Count, needs: number): Measure[] => (c.of === 0 ? [] : [{ label, now: ofWords(c), target: ofWords({ met: Math.ceil((needs / 100) * c.of), of: c.of }), met: (c.met / c.of) * 100 >= needs }]);
  const shown = s.outcomes.of > 0;
  return [
    { label: 'Year’s average', now: averageWords(s.average), target: `${t.average}%`, met: s.average === null ? null : Math.round(s.average) >= t.average },
    { label: 'Learning outcomes met', now: shown ? share(s.outcomes) : 'Not yet', target: `${t.outcomes}%`, met: shown ? (s.outcomes.met / s.outcomes.of) * 100 >= t.outcomes : null },
    ...all('Compulsory subjects', subjects, 100),
    ...all('Required projects', s.projects, t.projects),
    ...all('Assessments done', s.assessments, t.assessments),
    ...(shown ? [{ label: 'Critical skills still to show', now: String(s.critical.length), target: '0', met: s.critical.length === 0 }] : []),
  ];
}

interface Words {
  readonly title: string;
  readonly body: string;
}

/** Where a learner stands before anything is decided. It never says "repeat": only the school decides that. */
export function standingWords(s: Standing, child?: string): Words {
  const you = child === undefined;
  const then = s.kind === 'school' ? `${you ? 'Your' : 'The'} school decides at the end of the year.` : s.progression?.current ? 'Maple checks again each day as work is finished.' : 'Maple checks again when the year ends.';
  const today = `This is where ${you ? 'you stand' : `${child} stands`} today. ${then}`;
  if (s.standing === 'on_course') return { title: 'On course', body: today };
  if (s.standing === 'with_support') return { title: 'On course, with some support', body: today };
  if (s.standing === 'below') return { title: 'Not on course yet', body: `${you ? 'Your' : `${child}’s`} average is ${averageWords(s.average)} and the target is ${s.targets.average}%. ${then}` };
  return { title: 'Not enough marks yet', body: `Some marks are still to come, and a missing mark is never counted as zero. ${then}` };
}

export const classesLine = (s: Pick<Standing, 'level' | 'next'>): string => (s.next ? `${levelLabel(s.level)} to ${levelLabel(s.next)}` : levelLabel(s.level));

const DECISION_TONE: Readonly<Record<ReturnType<typeof goes>, Tone>> = { up: 'good', stay: 'warning', wait: 'warning' };
export const decisionTone = (k: Kind): Tone => (k === 'promote_support' || k === 'conditional' ? 'info' : DECISION_TONE[goes(k)]);

/** The Headteacher's decision in sentences, to the learner or about the child named. */
export function decisionWords(d: Decision, child?: string): string {
  const you = child === undefined;
  const kind = d.decided as Kind;
  const who = you ? 'You' : child;
  const on = d.starts_on ? ` on ${dayMonthYear(d.starts_on)}` : ' next year';
  const out = [`Approved by the Headteacher on ${dayMonthYear(d.decided_at)}.`];
  if (goes(kind) === 'up') out.push(`${who} ${you ? 'start' : 'starts'} ${className(d.class)}${on}.`);
  if (goes(kind) === 'stay') out.push(`${who} ${you ? 'do' : 'does'} ${levelLabel(d.from)} again, starting${on}.`);
  if (hasCondition(kind) && d.condition) out.push(`To meet${d.due_on ? ` by ${dayMonthYear(d.due_on)}` : ''}: ${d.condition}`);
  if (kind === 'academic_review') out.push('The school is looking at the year’s work again before it decides.');
  if (kind === 'insufficient') out.push('Some marks are missing. The school decides once they are in.');
  return out.join(' ');
}

/** A piece of study as the learner reads it: what it is about, then what to do and how long it takes. */
export const workWords = (w: Work): Words => ({ title: w.topic && w.topic !== w.subject ? `${w.subject}: ${w.topic}` : w.subject, body: [w.title, w.minutes > 0 ? `about ${w.minutes} min` : ''].filter(Boolean).join(', ') });

const NUMBERS = ['', 'this', 'these two', 'these three', 'these four', 'these five'] as const;
export const finishTitle = (n: number): string => (n === 0 ? 'A little more to do, then move up' : `Finish ${NUMBERS[n] ?? 'these'}, then move up`);
