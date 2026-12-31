/**
 * The teacher's activity form on the Go API: the class's choices as the form's lists, the draft as what a save sends,
 * and a stored form as a draft again. A draft save leaves out any part the teacher has not finished, because the API
 * stores only whole parts; the form itself is kept beside it, so nothing typed is lost.
 */
import type { StaffActivity } from '@/features/teacher/activities/activity-form';
import type { components } from '@/lib/api/schema';
import { parseDay, SCHOOL_DUE_HOUR, schoolDay, schoolTime } from '@/lib/format/dates';

import { changeWords, type Choice, type Criterion, type Draft, emptyDraft, NO_SOURCE, type FormLists, type FormQuestion, STEPS, thinkingOf, whole } from './form-page';
import { type Approach, approachOf, aspectOf, isBook, isVideo, missingLines, readingOf, tiedToOutcome, videoOf, withReport } from './source-page';

export type ApiClass = components['schemas']['ActivityFormClass'];
export type ApiChoices = components['schemas']['ActivityFormChoices'];
export type FormInput = components['schemas']['ActivityInput'];
type Situation = components['schemas']['ActivitySituation'];
type Cell = components['schemas']['ActivitySituationCell'];
type PartQuestion = components['schemas']['ActivityPartQuestion'];
type EvidenceKind = components['schemas']['ActivityEvidenceKind'];
type FormatName = components['schemas']['ActivityFormat'];

/** Types worked and marked as an Activity of Integration, which this form writes. */
const FORMAT_TYPES: readonly (Choice & { readonly key: Exclude<FormatName, ''> })[] = [
  { key: 'research', label: 'Research activity' },
  { key: 'case_study', label: 'Case study' },
  { key: 'book_report', label: 'Book report' },
  { key: 'video', label: 'Video-based activity' },
  { key: 'past_paper', label: 'Past-paper practice' },
  { key: 'group_assignment', label: 'Group assignment' },
];
/** Types written on a form of their own, and where that form is. */
export const OWN_FORMS: Readonly<Record<string, string>> = {
  assignment: '/teach/assignments/new',
  exercise: '/teach/assignments/new?type=exercise',
  project: '/teach/assignments/new?type=project',
  practical: '/teach/assignments/new?type=practical',
  group_project: '/teach/assignments/new?type=project',
  past_paper: '/teach/assignments/new?type=past_paper',
};
/** An Activity of Integration in a subject assessed by constructs, whose bases of assessment this form has no place for. */
export const BASES_FORM = '/teach/assignments/new?type=integration&form=bases';
const TYPES: readonly Choice[] = [
  { key: 'integration', label: 'Activity of Integration' },
  { key: 'assignment', label: 'Assignment' },
  { key: 'exercise', label: 'Exercise' },
  { key: 'project', label: 'Project' },
  { key: 'practical', label: 'Practical' },
  ...FORMAT_TYPES,
  { key: 'group_project', label: 'Group project' },
];

/** What learners can hand in today. Pictures, video, voice and presentations wait for attachments. */
const EVIDENCE: readonly (Choice & { readonly key: EvidenceKind })[] = [
  { key: 'written_report', label: 'Written explanation' },
  { key: 'data_calculations', label: 'Calculations' },
  { key: 'comparison_table', label: 'Comparison table' },
  { key: 'recommended_solution', label: 'Recommended solution' },
  { key: 'research_report', label: 'Research report' },
];

const LONGEST = 10080;
const id = (key: string): number | null => whole(key, 1, Number.MAX_SAFE_INTEGER);
const ids = (keys: readonly string[]): number[] => keys.map(id).filter((n): n is number => n !== null);
const written = (list: readonly string[]): string[] => list.map((t) => t.trim()).filter(Boolean);

const place = (c: ApiClass): string => (c.stream ? `${c.institution_id}:${c.stream}` : `c${c.id}`);

/**
 * The key each class goes by on the form, where a class and a subject are chosen apart: the classes of one stream share
 * a key, unless two of them teach the same subject.
 */
export function placeKeys(classes: readonly ApiClass[]): ReadonlyMap<number, string> {
  const twins = (c: ApiClass) => classes.filter((o) => place(o) === place(c) && o.subject_id === c.subject_id).length > 1;
  return new Map(classes.map((c) => [c.id, twins(c) ? `c${c.id}` : place(c)]));
}

export function classOf(classes: readonly ApiClass[], draft: Pick<Draft, 'classId' | 'subject'>): ApiClass | null {
  const keys = placeKeys(classes);
  return classes.find((c) => keys.get(c.id) === draft.classId && String(c.subject_id) === draft.subject) ?? null;
}

function classChoices(classes: readonly ApiClass[]): FormLists['classes'] {
  const keys = placeKeys(classes);
  const schools = new Set(classes.map((c) => c.institution_id)).size;
  const firsts = classes.filter((c, i) => classes.findIndex((o) => keys.get(o.id) === keys.get(c.id)) === i);
  return firsts.map((c) => {
    const key = keys.get(c.id) ?? '';
    const name = !c.stream ? `${c.level} ${c.title}` : key === `c${c.id}` ? `${c.stream} · ${c.title}` : c.stream;
    return { key, label: schools > 1 ? `${name}, ${c.institution}` : name, programme: [c.country, c.education_level].filter(Boolean).join(' · ') };
  });
}

/** Skills the work itself calls on, by what the tasks ask for. The teacher confirms each one. */
function askedFor(draft: Draft): readonly RegExp[] {
  const thinking = thinkingOf(draft.tasks.map((t) => t.text)).map((k) => k.name);
  const deep = draft.partTwo.on || thinking.some((n) => ['Analyse', 'Evaluate', 'Create'].includes(n));
  return [
    ...(deep ? [/critical|problem/i] : []),
    ...(draft.evidence.includes('data_calculations') ? [/math|comput|numer/i] : []),
    ...(draft.evidence.includes('written_report') || draft.evidence.includes('research_report') ? [/communicat/i] : []),
    ...(draft.participation === 'group' ? [/co-?operat|collab/i] : []),
    ...(thinking.includes('Create') ? [/creativ|innovat/i] : []),
  ];
}

/** The outcomes the activity is marked on: those its criteria name, or all it assesses until one does. */
function markedOn(draft: Draft): readonly string[] {
  const named = draft.criteria.map((c) => c.outcome).filter(Boolean);
  return named.length > 0 ? named : draft.outcomes;
}

const counted = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** What the form is filled in from. Until a class and a subject are chosen there are no choices, only the classes. */
export function listsOf(classes: readonly ApiClass[], choices: ApiChoices | null, draft: Draft, base: string): FormLists {
  const keys = placeKeys(classes);
  const here = classes.filter((c) => keys.get(c.id) === draft.classId);
  const topic = choices?.topics.find((t) => String(t.id) === draft.topic);
  const asked = askedFor(draft);
  const marked = markedOn(draft);
  return {
    types: TYPES,
    classes: classChoices(classes),
    subjects: here.map((c) => ({ key: String(c.subject_id), label: c.subject })),
    topics: (choices?.topics ?? []).map((t) => ({ key: String(t.id), label: t.name, term: t.term > 0 ? `Term ${t.term}` : '' })),
    subtopics: (topic?.subtopics ?? []).map((s) => ({ key: String(s.id), label: s.name })),
    outcomes: (topic?.outcomes ?? [])
      .filter((o) => !draft.subtopic || o.subtopic_id === null || String(o.subtopic_id) === draft.subtopic || draft.outcomes.includes(String(o.id)))
      .map((o) => ({ key: String(o.id), label: o.text, verified: topic?.verified ?? false })),
    skills: (choices?.skills ?? []).map((k) => ({ key: String(k.id), label: k.name, suggested: Boolean(topic?.skills.includes(k.id)) || asked.some((a) => a.test(k.name)) })),
    evidence: EVIDENCE,
    squads: (choices?.squads ?? []).map((q) => ({ key: String(q.id), label: q.name })),
    learners: (choices?.learners ?? []).map((l) => ({ key: String(l.id), label: l.name, face: l.photo ? { uri: `${base}${l.photo}` } : null })),
    resources: (choices?.resources ?? []).map((r) => ({ key: r.id, label: r.kind === 'video' ? `${r.title} (video)` : r.title })),
    books: (choices?.resources ?? []).filter((r) => isBook(r.kind)).map((r) => ({ key: r.id, label: r.title })),
    videos: (choices?.resources ?? []).filter((r) => isVideo(r.kind)).map((r) => ({ key: r.id, label: r.title })),
    followUpTasks: (choices?.follow_up_tasks ?? [])
      .filter((t) => marked.length === 0 || String(t.id) === draft.followUp.task || t.outcomes.some((o) => marked.includes(String(o))))
      .map((t) => ({ key: String(t.id), label: t.title, meta: [t.minutes ? counted(t.minutes, 'minute') : '', t.marks === null ? 'marked by level' : counted(t.marks, 'mark'), 'no guidance'].filter(Boolean).join(' · ') })),
  };
}

const withoutCurriculum = (d: Draft): Draft => ({
  ...d,
  topic: '',
  subtopic: '',
  outcomes: [],
  skills: [],
  source: NO_SOURCE,
  tasks: d.tasks.map((t) => ({ ...t, resource: '' })),
  followUp: { ...d.followUp, task: '' },
});

/** A choice the class no longer has is let go: another class's learners, another subject's curriculum, another topic's outcomes. */
function moved(before: Draft, merged: Draft, classes: readonly ApiClass[]): Draft {
  if (merged.classId === before.classId && merged.subject === before.subject) return merged;
  const keys = placeKeys(classes);
  const here = classes.filter((c) => keys.get(c.id) === merged.classId);
  const kept = here.some((c) => String(c.subject_id) === merged.subject);
  const next = { ...merged, subject: kept ? merged.subject : here.length === 1 ? String(here[0].subject_id) : '', settings: { ...merged.settings, chosen: [] } };
  const [was, now] = [classOf(classes, before), classOf(classes, next)];
  const same = was !== null && now !== null && was.class_level_id === now.class_level_id && was.subject_id === now.subject_id && was.institution_id === now.institution_id;
  return same ? next : withoutCurriculum(next);
}

/** The draft after a change, with everything the change makes untrue put right. */
export function follow(draft: Draft, patch: Partial<Draft>, classes: readonly ApiClass[], choices: ApiChoices | null): Draft {
  const changed = moved(draft, { ...draft, ...patch }, classes);
  const typed = changed.type === draft.type ? changed : { ...changed, source: NO_SOURCE };
  const report = typed.source.item !== draft.source.item ? approachOf(typed, choices, null) : null;
  const next = report ? withReport(typed, report) : typed;
  const topic = choices?.topics.find((t) => String(t.id) === next.topic);
  const newTopic = next.topic !== draft.topic;
  const outcomes = newTopic ? next.outcomes.filter((o) => topic?.outcomes.some((x) => String(x.id) === o)) : next.outcomes;
  const linked = (o: string) => (outcomes.includes(o) ? o : '');
  const exam = next.guidance.mode === 'exam' && next.settings.discussion === 'open';
  return tiedToOutcome({
    ...next,
    subtopic: newTopic && next.subtopic === draft.subtopic ? '' : next.subtopic,
    outcomes,
    tasks: next.tasks.map((t) => ({ ...t, outcome: linked(t.outcome) })),
    criteria: next.criteria.map((c) => ({ ...c, outcome: linked(c.outcome) })),
    settings: exam ? { ...next.settings, discussion: 'after_hand_in' } : next.settings,
  });
}

const MONEY = /^([A-Z]{2,4})\s*(\d{1,3}(?:,\d{3})+|\d+)$/;
const figure = (text: string): number | null => whole(text.replace(/,/g, ''), 0, Number.MAX_SAFE_INTEGER);

function cellOf(text: string): Cell {
  const money = MONEY.exec(text.trim());
  return money ? { amount: Number(money[2].replace(/,/g, '')), currency: money[1] } : { text: text.trim() };
}

function situationOf(draft: Draft, before: Situation | null | undefined): Situation | null {
  const { table } = draft;
  if (!table || !wholeTable(draft)) return null;
  return {
    title: before?.title ?? '',
    columns: table.columns.map((label) => ({ label: label.trim(), picture: before?.columns.find((c) => c.label === label.trim())?.picture ?? '' })),
    rows: table.rows.map((r) => ({ label: r.label.trim(), short: before?.rows.find((b) => b.label === r.label.trim())?.short ?? r.label.trim(), cells: r.cells.map(cellOf) })),
  };
}

const wholeTable = ({ table }: Draft): boolean => !table || (table.columns.every((c) => c.trim()) && table.rows.every((r) => r.label.trim() && r.cells.every((c) => c.trim())));

const isWhole = (c: Criterion): boolean => c.name.trim() !== '' && whole(c.marks, 1, 100) !== null && Object.values(c.levels).every((l) => l.trim());

function questionOf(q: FormQuestion): PartQuestion | null {
  const parts = written(q.parts);
  const prompt = q.prompt.trim();
  if (!prompt || (q.kind === 'figures' && parts.length < 1) || (q.kind === 'choice' && parts.length < 2)) return null;
  const blank = { kind: q.kind, prompt, placeholder: '', fields: [], options: [] };
  if (q.kind === 'figures') return { ...blank, fields: parts.map((label, i) => ({ key: `f${i + 1}`, label })) };
  if (q.kind === 'choice') return { ...blank, placeholder: 'Say why...', options: parts };
  return { ...blank, placeholder: 'Write your answer...' };
}

type ChangeInput = NonNullable<components['schemas']['ActivitySecondPartDetail']['change']>;

function changeOf({ partTwo: { change } }: Draft, picture: string): ChangeInput | null {
  const [from, to] = [figure(change.from), figure(change.to)];
  if (!change.label.trim() || !change.currency.trim() || from === null || to === null || from === to) return null;
  return { label: change.label.trim(), currency: change.currency.trim(), from, to, picture, per: change.per.trim() };
}

function secondPartOf(draft: Draft, before: StaffActivity['second_part'] | undefined): NonNullable<FormInput['second_part']> | null {
  const { partTwo } = draft;
  const intro = partTwo.intro.trim();
  const questions = partTwo.questions.map(questionOf).filter((q) => q !== null);
  const criteria = draft.criteria.filter(isWhole);
  const marked = criteria.some((c) => c.part === 'two') && criteria.some((c) => c.part !== 'two');
  if (!partTwo.on || !partTwo.title.trim() || !intro || questions.length === 0 || !marked) return null;
  const was = before?.detail;
  return {
    prompt: [changeWords(partTwo.change), intro].filter(Boolean).join(' '),
    teacher_notes: before?.teacher_notes ?? '',
    detail: {
      title: partTwo.title.trim(),
      intro,
      heading: was?.heading || 'Revisit your decision',
      table_note: was?.table_note || 'Before the change',
      challenge: partTwo.challenge as components['schemas']['ActivitySecondPartDetail']['challenge'],
      minutes: whole(partTwo.minutes, 1, LONGEST),
      show_percent: partTwo.showPercent,
      squad_before: partTwo.squadBefore,
      change: changeOf(draft, was?.change?.picture ?? ''),
      questions,
    },
  };
}

function guidanceOf(draft: Draft): NonNullable<FormInput['guidance']> {
  const { mode, steps, strategies, explainStrategy, checks, afterMarking } = draft.guidance;
  return {
    mode: mode === 'none' ? 'independent' : mode,
    detail: {
      steps: Object.fromEntries(STEPS.map(({ key }) => [key, { prompts: written(steps[key].prompts), required: steps[key].required, photos: steps[key].photos }])),
      strategies: [...strategies],
      explain_strategy: explainStrategy,
      checks: [...checks],
      task_prompts: draft.tasks.filter((t) => t.text.trim()).map((t) => t.prompt.trim()),
      after_marking: afterMarking.trim(),
    },
  };
}

function guideOf(draft: Draft): NonNullable<FormInput['teacher_guide']> {
  return {
    expected: Object.fromEntries(STEPS.map(({ key }) => [key, draft.guidance.steps[key].expected.trim()]).filter(([, says]) => says)),
    results: draft.partTwo.results.map((r) => ({ label: r.label.trim(), value: r.value.trim() })).filter((r) => r.label && r.value),
    conclusions: draft.partTwo.conclusions.trim(),
    misconceptions: written(draft.misconceptions),
    other_methods: draft.otherMethods,
    part_marks: draft.partMarks,
  };
}

function timeOf(text: string, hour: number): string | null {
  const read = parseDay(text);
  return 'day' in read ? schoolTime(read.day, hour) : null;
}

function settingsOf(draft: Draft, cls: ApiClass): NonNullable<FormInput['settings']> {
  const { purpose, to, chosen, opens } = draft.settings;
  type S = components['schemas']['ActivitySettings'];
  return {
    purpose: purpose as S['purpose'],
    difficulty: draft.difficulty as S['difficulty'],
    participation: draft.participation as S['participation'],
    opens_at: timeOf(opens, 0),
    audience: { to, class_id: cls.id, squad_ids: to === 'squads' ? ids(chosen) : [], learner_ids: to === 'learners' ? ids(chosen) : [] },
  };
}

function ruleOf({ followUp: f }: Draft): NonNullable<FormInput['follow_up_rule']> {
  if (!f.on) return { on: false };
  type R = components['schemas']['ActivityFollowUpRuleInput'];
  return { on: true, task_id: id(f.task), purpose: f.purpose as R['purpose'], category: f.category as R['category'], receivers: f.receivers, below: whole(f.below, 1, 100), rules: [...f.rules] as R['rules'], retention: f.retention };
}

/** The form as it is kept with the activity and in a template. */
export const formOf = (draft: Draft): { version: 1; draft: Draft } => ({ version: 1, draft });

export interface SaveAs {
  readonly publish: boolean;
  /** The activity as last stored, whose pictures and headings the form has no box for; null for a new one. */
  readonly before: StaffActivity | null;
  /** How a book report's book is read; null for any other type. */
  readonly approach?: Approach | null;
}

type Line = StaffActivity['rubric']['criteria'][number];

/** What each line scores in a book report, which the form has no box for: the stored line of its name, else the one in its place. */
function aspectsOf(names: readonly string[], before: readonly Line[]): Line['aspect'][] {
  return names.map((name, i) => {
    const same = before.find((b) => b.name === name);
    const place = before[i];
    return (same ?? (place && !names.includes(place.name) ? place : undefined))?.aspect ?? '';
  });
}

/** What a save sends for the class. Check savable first, and unfinished before a publish. */
export function inputOf(draft: Draft, cls: ApiClass, { publish, before, approach = null }: SaveAs): FormInput {
  const tasks = draft.tasks.filter((t) => t.text.trim());
  const second = secondPartOf(draft, before?.second_part);
  const criteria = draft.criteria.filter((c) => isWhole(c) && (c.part !== 'two' || second !== null));
  const aspects = aspectsOf(criteria.map((c) => c.name.trim()), before?.rubric?.criteria ?? []);
  return {
    kind: 'integration',
    format: FORMAT_TYPES.find((t) => t.key === draft.type)?.key ?? '',
    reading: readingOf(draft, approach?.key ?? before?.reading?.approach ?? 'information'),
    video: videoOf(draft),
    title: draft.title.trim(),
    class_level_id: cls.class_level_id,
    subject_id: cls.subject_id,
    school_id: cls.institution_id,
    term_id: before?.term_id ?? null,
    framing: before?.framing ?? '',
    supporting_info: before?.supporting_info ?? '',
    expected_output: before?.expected_output ?? '',
    materials: before?.materials ?? '',
    teacher_notes: before?.teacher_notes ?? '',
    hero_picture: before?.hero_picture ?? '',
    learning_goals: [...(before?.learning_goals ?? [])],
    scenario: draft.situation.trim(),
    situation: situationOf(draft, before?.situation),
    tasks: tasks.map((t) => t.text.trim()),
    task_details: tasks.map((t) => ({ competency_id: id(t.outcome), resource_id: t.resource })),
    minutes: whole(draft.minutes, 10, LONGEST),
    evidence_kinds: EVIDENCE.map((e) => e.key).filter((k) => draft.evidence.includes(k)),
    topic_ids: ids([draft.topic]),
    competency_ids: ids(draft.outcomes),
    element_ids: ids(draft.skills),
    guidance: guidanceOf(draft),
    second_part: second,
    rubric: {
      title: draft.title.trim(),
      criteria: criteria.map((c, i) => ({
        name: c.name.trim(),
        competency_id: id(c.outcome),
        evidence: c.look.trim(),
        descriptors: { further_practice: c.levels.further.trim(), developing: c.levels.developing.trim(), demonstrating: c.levels.demonstrating.trim() },
        max_marks: whole(c.marks, 1, 100),
        second_part: c.part === 'two',
        part: c.part === 'two' ? '' : c.part,
        aspect: aspectOf(c, approach) || aspects[i],
      })),
    },
    teacher_guide: guideOf(draft),
    settings: settingsOf(draft, cls),
    due_at: timeOf(draft.settings.due, SCHOOL_DUE_HOUR),
    discussion: draft.settings.discussion,
    allow_revision: draft.settings.improve,
    follow_up_rule: ruleOf(draft),
    form: { ...formOf(draft) },
    publish,
  };
}

/** Whether the API can hold the draft yet: an activity has a title, a class level and a subject from the start. */
export const savable = (draft: Draft, cls: ApiClass | null): cls is ApiClass => cls !== null && draft.title.trim() !== '';

/** Parts a save would leave out that the form's own list of problems does not name. Nothing goes missing from a published activity unsaid. */
export function unfinished(draft: Draft, now: Date = new Date(), approach: Approach | null = null): readonly string[] {
  const { partTwo, settings } = draft;
  const { label, currency, from, to } = partTwo.change;
  const begun = [label, currency, from, to].some((t) => t.trim());
  const due = parseDay(settings.due);
  return [
    ...(wholeTable(draft) ? [] : ['Fill in every cell of the scenario’s table, or remove the rows you don’t need.']),
    ...(partTwo.on && begun && changeOf(draft, '') === null ? ['Finish the figure that changes in Part 2: its name, its currency, and what it was and is now in whole numbers.'] : []),
    ...(partTwo.on && partTwo.results.some((r) => Boolean(r.label.trim()) !== Boolean(r.value.trim())) ? ['Give each expected result in Part 2 a name and a value.'] : []),
    ...('day' in due && due.day < schoolDay(now) ? ['The due date has passed. Choose today or later.'] : []),
    ...missingLines(draft, approach),
  ];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `stored` laid over `blank`: what an older form lacks, or holds in another shape, falls back to the empty form's. */
function laidOver<T>(blank: T, stored: unknown): T {
  if (Array.isArray(blank)) return (Array.isArray(stored) ? stored : blank) as T;
  if (!isRecord(blank)) return (blank === null || typeof stored === typeof blank ? (stored ?? blank) : blank) as T;
  if (!isRecord(stored)) return blank;
  return Object.fromEntries(Object.entries(blank).map(([key, value]) => [key, laidOver(value, stored[key])])) as T;
}

/** A stored form as a draft, in the class the activity is given to; null for one this form did not write. */
export function draftOf(form: unknown, classes: readonly ApiClass[], classId: number | null): Draft | null {
  if (!isRecord(form) || form.version !== 1 || !isRecord(form.draft)) return null;
  const draft = laidOver(emptyDraft(), form.draft);
  const cls = classes.find((c) => c.id === classId);
  return cls ? { ...draft, classId: placeKeys(classes).get(cls.id) ?? draft.classId, subject: String(cls.subject_id) } : draft;
}
