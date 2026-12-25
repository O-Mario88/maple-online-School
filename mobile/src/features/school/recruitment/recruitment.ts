/**
 * Recruitment & transitions (Edwin's School Connect mockup 20) as the page draws it, and how the Go API's answer
 * becomes that. Small groups of visitors arrive hidden and are drawn as hidden, never as none.
 */
import { MONTHS } from '@/features/learner/exams/apply/candidateStep';
import type { Tone } from '@/features/portal/tokens';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

type Schemas = components['schemas'];
export type RecruitmentInput = Schemas['SchoolRecruitment'];
type Prospect = Schemas['RecruitmentProspect'];
type Shared = Schemas['NetworkShared'];

export const PAGE_SIZE = 6;
const DAY_MS = 24 * 60 * 60 * 1000;
const RECENT_DAYS = 14;
const PERCENT = 100;
const NO_FIGURE = '–';

export interface Change {
  text: string;
  way: 'up' | 'down' | 'level';
}

export interface KpiRow {
  key: string;
  icon: IconName;
  title: string;
  line: string;
  value: string;
  change: (Change & { vs: string }) | null;
}

export interface FunnelRow {
  label: string;
  line: string;
  value: string;
  count: string;
}

export interface Detail {
  label: string;
  value: string;
  /** The files behind the value, which the school can open (the attached documents). */
  files?: readonly AttachedFile[];
}

/** A file an applicant attached, by the document it is for. */
export interface AttachedFile {
  key: string;
  name: string;
}

export interface ProspectRow {
  learner: number;
  name: string;
  context: string;
  interest: string;
  status: { label: string; tone: Tone };
  last: string;
  action: 'invite' | 'invited' | 'review';
  invited: string;
  application: number | null;
  details: Detail[];
}

export interface AdmittedRow {
  id: number;
  name: string;
  group: string;
  offered: string;
  details: Detail[];
}

export interface RecruitmentPage {
  school: string;
  kpis: KpiRow[];
  funnel: FunnelRow[];
  trend: { labels: string[]; values: number[]; max: number; empty: boolean; last: { label: string; value: string; change: Change | null } };
  prospects: ProspectRow[];
  admitted: AdmittedRow[];
  transition: { count: string; change: Change | null; good: boolean; track: string; line: string };
}

const figure = (n: number): string => n.toLocaleString('en-US');
const signed = (n: number, digits = 0): string => `${n > 0 ? '+' : '−'}${Math.abs(n).toFixed(digits)}`;
const wayOf = (n: number): Change['way'] => (n > 0 ? 'up' : n < 0 ? 'down' : 'level');

/** How a figure moved, in whole per cent; nothing to say when there was nothing before. */
export function changeOf(now: number, before: number): Change | null {
  if (before <= 0) return null;
  const pct = Math.round(((now - before) / before) * PERCENT);
  return pct === 0 ? { text: 'No change', way: 'level' } : { text: `${signed(pct)}%`, way: wayOf(pct) };
}

function pointsOf(now: number | null, before: number | null): Change | null {
  if (now === null || before === null) return null;
  // Compared as drawn, so 8.1% beside 6.9% is always +1.2.
  const points = (Math.round(now * 1000) - Math.round(before * 1000)) / 10;
  return points === 0 ? { text: 'No change', way: 'level' } : { text: `${signed(points, 1)} pp`, way: wayOf(points) };
}

const on = (iso: string): string => {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

const midnight = (iso: string): number => new Date(iso).setHours(0, 0, 0, 0);

function lastLabel(iso: string, asOf: string): string {
  const days = Math.round((midnight(asOf) - midnight(iso)) / DAY_MS);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return days <= RECENT_DAYS ? `${days} days ago` : on(iso);
}

const LAST_O_LEVEL = 4;

/** "S2" as "S.2 (O-Level)"; anything else stays as it was given. */
function interestLabel(v: string): string {
  const [, stage, year] = /^([SP])(\d)$/.exec(v) ?? [];
  if (!stage) return v || 'Not given yet';
  const level = stage === 'P' ? 'Primary' : Number(year) <= LAST_O_LEVEL ? 'O-Level' : 'A-Level';
  return `${stage}.${year} (${level})`;
}

const CONTEXT: Record<Prospect['context'], string> = {
  independent: 'Independent learner',
  overseas: 'Independent (overseas)',
  returning: 'Returning to school',
  school: 'At another school',
};

const STAGE: Record<Prospect['stage'], ProspectRow['status']> = {
  discovery: { label: 'Discovery', tone: 'green' },
  engaged: { label: 'Engaged', tone: 'green' },
  ready: { label: 'Ready to apply', tone: 'green' },
  applied: { label: 'Applied', tone: 'blue' },
};

/** What the learner agreed to give the school when they applied. */
function sharedDetails(shared: Shared | null): Detail[] {
  if (!shared) return [];
  const { applicant: a, guardian: g, current: c, academic: ac } = shared;
  const rows: Detail[] = [
    { label: 'Applying for', value: shared.applying_for },
    { label: 'Date of birth', value: on(`${a.dob}T00:00:00`) },
    { label: 'Gender and nationality', value: `${a.gender}, ${a.nationality}` },
    { label: 'Now at', value: [c?.school, c?.grade].filter(Boolean).join(', ') },
    { label: 'PLE aggregate', value: `${ac.ple_aggregate} (${ac.ple_year})` },
    { label: 'Stream', value: ac.stream },
    { label: 'Day or boarding', value: ac.boarding ?? '' },
    { label: 'Learning needs', value: ac.needs ?? '' },
    { label: 'Parent or guardian', value: `${g.name}, ${g.relationship.toLowerCase()}` },
    { label: 'Phone', value: g.phone },
    { label: 'Email', value: g.email ?? '' },
  ];
  const files = shared.documents.map((d) => ({ key: d.id, name: d.file }));
  return [...rows, { label: 'Documents', value: files.map((f) => f.name).join(', '), files }].filter((d) => d.value);
}

function prospectRow(p: Prospect, asOf: string): ProspectRow {
  return {
    learner: p.learner,
    name: p.name,
    context: CONTEXT[p.context],
    interest: interestLabel(p.interest),
    status: STAGE[p.stage],
    last: lastLabel(p.last_activity, asOf),
    action: p.stage === 'applied' ? 'review' : p.invited_at ? 'invited' : 'invite',
    invited: p.invited_at ? `Invited ${on(p.invited_at)}` : '',
    application: p.application,
    details: sharedDetails(p.shared),
  };
}

function kpiRows(k: RecruitmentInput['kpis']): KpiRow[] {
  const beside = (change: Change | null, vs: string) => (change ? { ...change, vs } : null);
  const month = 'vs. last month';
  const share = k.conversion_rate;
  return [
    { key: 'external', icon: 'people', title: 'External candidates', line: 'Applied, not yet enrolled', value: figure(k.external_candidates), change: beside(changeOf(k.external_candidates, k.external_candidates_before), month) },
    { key: 'active', icon: 'cap', title: 'Active enrolments', line: 'Current learners', value: figure(k.active_enrolments), change: beside(changeOf(k.active_enrolments, k.active_enrolments_before), month) },
    { key: 'conversion', icon: 'funnel', title: 'Conversion rate', line: 'Discovery → Admission', value: share === null ? NO_FIGURE : `${(share * PERCENT).toFixed(1)}%`, change: beside(pointsOf(share, k.conversion_rate_before), month) },
    { key: 'transitions', icon: 'swap', title: 'Independent → Institutional', line: 'Transitions (last 12 months)', value: figure(k.independent_transitions_12m), change: beside(changeOf(k.independent_transitions_12m, k.independent_transitions_prior_12m), 'vs. prior 12 months') },
    { key: 'admissions', icon: 'award', title: 'Admissions this month', line: 'Confirmed enrolments', value: figure(k.admissions_this_month), change: beside(changeOf(k.admissions_this_month, k.admissions_last_month), month) },
  ];
}

function funnelRows(f: RecruitmentInput['funnel'], few: string): FunnelRow[] {
  const row = (label: string, line: string, n: number | null): FunnelRow => {
    const value = n === null ? few : figure(n);
    if (n === null || !f.discovery) return { label, line, value, count: value };
    const share = (n / f.discovery) * PERCENT;
    return { label, line, value, count: `${value} (${share === PERCENT ? share : share.toFixed(1)}%)` };
  };
  return [
    row('Discovery', 'Visited the school’s profile', f.discovery),
    row('Engaged', 'Enquired or sent an exam application', f.engaged),
    row('Applied', 'Submitted an application', f.applied),
    row('Admitted', 'Offered a place', f.admitted),
  ];
}

const TICKS = 5;

/** The top of the chart: a round number over the highest point that five even steps reach. */
function ceiling(highest: number): number {
  const step = Math.max(highest, TICKS) / TICKS;
  const size = 10 ** Math.floor(Math.log10(step));
  const round = [1, 2, 5, 10].find((m) => m * size >= step) ?? 10;
  return round * size * TICKS;
}

function trendOf(trend: RecruitmentInput['trend'], few: string): RecruitmentPage['trend'] {
  const labels = trend.map((t) => MONTHS[Number(t.month.slice(5)) - 1]);
  const values = trend.map((t) => t.discovery ?? 0);
  const [before, now] = trend.slice(-2).map((t) => t.discovery);
  return {
    labels,
    values,
    max: ceiling(Math.max(...values)),
    empty: trend.every((t) => t.discovery === null),
    last: { label: labels[labels.length - 1], value: now === null ? few : figure(now), change: changeOf(now ?? 0, now === null ? 0 : (before ?? 0)) },
  };
}

function transitionOf(now: number, before: number): RecruitmentPage['transition'] {
  const more = now - before;
  const base = { count: figure(now), change: changeOf(now, before), good: more >= 0 };
  if (now === 0 && before === 0) return { ...base, track: 'None yet', line: 'A learner counts here once you confirm their enrolment.' };
  if (more === 0) return { ...base, track: 'Level with last year', line: `${figure(now)} in both years` };
  return { ...base, track: more > 0 ? 'On track' : 'Behind last year', line: `${signed(more)} transition${Math.abs(more) === 1 ? '' : 's'} vs. previous year (${figure(before)} → ${figure(now)})` };
}

export function adaptRecruitment(input: RecruitmentInput): RecruitmentPage {
  const few = `Under ${input.min_cohort}`;
  return {
    school: input.school_name,
    kpis: kpiRows(input.kpis),
    funnel: funnelRows(input.funnel, few),
    trend: trendOf(input.trend, few),
    prospects: input.prospective.map((p) => prospectRow(p, input.as_of)),
    admitted: input.admitted.map((a) => ({ id: a.id, name: a.name, group: a.applying_for, offered: on(a.offered_at), details: sharedDetails(a.shared) })),
    transition: transitionOf(input.kpis.independent_transitions_12m, input.kpis.independent_transitions_prior_12m),
  };
}

/** What sending the invitation does. */
export function inviteNote(names: readonly string[], school: string): string {
  const who = names.length === 1 ? `${names[0]} and their family` : `these ${names.length} learners and their families`;
  return `Maple tells ${who} that ${school} would like them to apply. They choose whether to, and you aren’t given their contact details. Each learner is invited once a year.`;
}

/** What confirming does: the one step that makes someone the school's learner. */
export function enrolmentNote(names: readonly string[], school: string): string {
  const who = names.length === 1 ? `${names[0]} becomes a learner` : `These ${names.length} learners become learners`;
  return `${who} of ${school}, counted once as a transition. They keep their Maple account and everything they have learned.`;
}
