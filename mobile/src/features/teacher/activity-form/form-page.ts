/**
 * The teacher's activity form (Edwin's specification and mockup of 24 December 2026) as the page works on it: the
 * draft, the lists it is chosen from, what each tab still asks for, and the sums Maple does for the teacher. The same
 * draft is drawn from the sample in the design build and from the Go API in the real one.
 */
import type { Picture } from '@/components/picture';
import type { CheckKey, StrategyKey } from '@/features/learner/activity/activity-page';
import type { components } from '@/lib/api/schema';
import { parseDay, schoolDay } from '@/lib/format/dates';

import type { PaperPart } from './paper-page';
import { sourceProblems } from './source-page';

export const TABS = [
  { key: 'details', label: 'Details' },
  { key: 'scenario', label: 'Scenario & tasks' },
  { key: 'guidance', label: 'Guidance' },
  { key: 'part2', label: 'Part 2' },
  { key: 'assessment', label: 'Assessment' },
  { key: 'settings', label: 'Assignment settings' },
] as const;
/** The seventh step has no tab in the design: "Review & publish" opens it. */
export type FormTab = (typeof TABS)[number]['key'] | 'review';
const ORDER: readonly FormTab[] = [...TABS.map((t) => t.key), 'review'];
export const tabName = (tab: FormTab): string => TABS.find((t) => t.key === tab)?.label ?? 'Review & publish';

export function tabOf(raw: string | undefined): FormTab {
  return ORDER.find((t) => t === raw) ?? 'details';
}

/** The tabs a form has: a past paper brings its own tasks, guidance and marking, so it is all on Details. */
export const tabsOf = (source: Pick<FormSource, 'paper'>): readonly (typeof TABS)[number][] => (source.paper ? TABS.slice(0, 1) : TABS);

export function nextTab(tab: FormTab, by: 1 | -1, tabs: readonly { readonly key: FormTab }[] = TABS): FormTab | null {
  const order: readonly FormTab[] = [...tabs.map((t) => t.key), 'review'];
  return order[order.indexOf(tab) + by] ?? null;
}

export const MODES = [
  { key: 'none', label: 'None', says: 'Learners work with no prompts.' },
  { key: 'light', label: 'Light', says: 'Prompts stay folded until a learner opens them. Good for revision.' },
  { key: 'guided', label: 'Guided', says: 'Prompts are shown at each step. Good for new learning.' },
  { key: 'structured', label: 'Structured', says: 'Prompts are shown, and the steps you mark need a response before hand-in.' },
  { key: 'exam', label: 'Exam', says: 'No prompts, notes or squad discussion until hand-in.' },
] as const;
export type Mode = (typeof MODES)[number]['key'];

export const STEPS = [
  { key: 'understand', label: 'Understand', says: 'Learners make sense of the problem before they try to solve it.' },
  { key: 'plan', label: 'Plan', says: 'Learners choose a strategy and say why it fits.' },
  { key: 'solve', label: 'Solve', says: 'Learners show their working on each task.' },
  { key: 'reflect', label: 'Reflect', says: 'Learners check their answer, and look back once it is marked.' },
] as const;
export type StepKey = (typeof STEPS)[number]['key'];

export interface Step {
  readonly prompts: readonly string[];
  /** A response is needed before hand-in. */
  readonly required: boolean;
  readonly photos: boolean;
  /** What a satisfactory response shows. Never sent to a learner. */
  readonly expected: string;
}
export type Steps = Readonly<Record<StepKey, Step>>;

export interface Guidance {
  readonly mode: Mode;
  readonly steps: Steps;
  readonly strategies: readonly StrategyKey[];
  /** The learner must say why the strategy fits. */
  readonly explainStrategy: boolean;
  /** What the learner ticks before handing in. */
  readonly checks: readonly CheckKey[];
  /** Asked once the work is marked. */
  readonly afterMarking: string;
}

export interface FormTask {
  readonly id: string;
  readonly text: string;
  /** The learning outcome it asks for, by id; '' where none is linked. */
  readonly outcome: string;
  /** The Solve prompt that goes with it. */
  readonly prompt: string;
  /** What a learner may open while doing it, by its place in the lists; '' for nothing. */
  readonly resource: string;
}

export interface Table {
  readonly columns: readonly string[];
  readonly rows: readonly { readonly label: string; readonly cells: readonly string[] }[];
}

export interface Criterion {
  readonly id: string;
  readonly name: string;
  readonly marks: string;
  readonly outcome: string;
  /** What to look for, which learners also read. */
  readonly look: string;
  readonly levels: { readonly further: string; readonly developing: string; readonly demonstrating: string };
  /** The part of the work it marks: one of the four steps, Part 2, or the whole. */
  readonly part: StepKey | 'two' | '';
  /** What it scores in a book report, where Maple proposed it; the form has no box for it. */
  readonly aspect?: components['schemas']['ActivityCriterionAspect'];
}

export interface Change {
  readonly label: string;
  readonly currency: string;
  readonly from: string;
  readonly to: string;
  /** What the figure is for: "per bag"; '' for the whole. */
  readonly per: string;
}

export type QuestionKind = 'text' | 'figures' | 'choice';

export interface FormQuestion {
  readonly id: string;
  readonly prompt: string;
  readonly kind: QuestionKind;
  /** The figures it asks for, or the answers to choose from; none for a written answer. */
  readonly parts: readonly string[];
}

export interface PartTwo {
  readonly on: boolean;
  readonly title: string;
  readonly challenge: string;
  readonly minutes: string;
  readonly intro: string;
  readonly change: Change;
  readonly showPercent: boolean;
  readonly questions: readonly FormQuestion[];
  /** The teacher's own results to mark against. Never sent to a learner. */
  readonly results: readonly { readonly label: string; readonly value: string }[];
  readonly conclusions: string;
  readonly squadBefore: boolean;
}

export interface FollowUp {
  readonly on: boolean;
  /** The task that checks the same outcome again, by id; '' for none yet. */
  readonly task: string;
  readonly purpose: string;
  readonly category: string;
  readonly receivers: 'manual' | 'performance' | 'recommended';
  readonly below: string;
  /** What in marked work proposes a learner for it, by the rule's key. */
  readonly rules: readonly string[];
  readonly retention: boolean;
}

export interface Settings {
  readonly purpose: string;
  readonly to: 'class' | 'squads' | 'learners';
  readonly chosen: readonly string[];
  readonly opens: string;
  readonly due: string;
  readonly discussion: 'after_hand_in' | 'open' | 'closed';
  readonly improve: boolean;
}

/** The book or video the activity is on: its library id, a book's chapter, and the pages or the minutes as typed. */
export interface Source {
  readonly item: string;
  readonly chapter: string;
  readonly span: string;
}

export const NO_SOURCE: Source = { item: '', chapter: '', span: '' };

export interface Draft {
  readonly title: string;
  readonly type: string;
  readonly classId: string;
  readonly subject: string;
  readonly topic: string;
  readonly subtopic: string;
  readonly minutes: string;
  readonly difficulty: string;
  readonly participation: string;
  readonly source: Source;
  readonly outcomes: readonly string[];
  readonly skills: readonly string[];
  readonly situation: string;
  readonly table: Table | null;
  readonly tasks: readonly FormTask[];
  readonly evidence: readonly string[];
  readonly guidance: Guidance;
  readonly partTwo: PartTwo;
  readonly criteria: readonly Criterion[];
  readonly misconceptions: readonly string[];
  readonly otherMethods: boolean;
  readonly partMarks: boolean;
  readonly settings: Settings;
  readonly followUp: FollowUp;
}

export interface Choice {
  readonly key: string;
  readonly label: string;
}

/** What the draft's choices are made from, for the class and subject it names. */
export interface FormLists {
  readonly types: readonly Choice[];
  readonly classes: readonly (Choice & { readonly programme: string })[];
  readonly subjects: readonly Choice[];
  readonly topics: readonly (Choice & { readonly term: string })[];
  readonly subtopics: readonly Choice[];
  readonly outcomes: readonly (Choice & { readonly verified: boolean })[];
  readonly skills: readonly (Choice & { readonly suggested: boolean })[];
  readonly evidence: readonly Choice[];
  readonly squads: readonly Choice[];
  readonly learners: readonly (Choice & { readonly face: Picture | null })[];
  /** The teacher's own library: notes, videos and files a task can carry. */
  readonly resources: readonly Choice[];
  /** Those of the library a book report, or a video-based activity, can be on. */
  readonly books: readonly Choice[];
  readonly videos: readonly Choice[];
  readonly followUpTasks: readonly (Choice & { readonly meta: string })[];
}

export type SaveState = 'saved' | 'saving' | 'changed' | 'failed';
export type Suggesting = 'prompts' | 'review';

export interface Suggestion {
  readonly id: string;
  /** What Maple proposes, and why. */
  readonly text: string;
  readonly why: string;
  /** The step a prompt goes to; a point of a review has none. */
  readonly step: StepKey | null;
}

/** Where the form's draft lives and what the teacher can do with it. An action rejects, with its reason, when it is refused. */
export interface FormSource {
  readonly draft: Draft;
  readonly change: (patch: Partial<Draft>) => void;
  readonly lists: FormLists;
  readonly art: Picture | null;
  readonly status: 'draft' | 'published';
  readonly saved: SaveState;
  /** Why the last save was refused, in the server's words. */
  readonly why?: string | null;
  /** Which past paper is set and when, where the form sets one. */
  readonly paper?: PaperPart;
  readonly actions: {
    readonly publish: () => Promise<void>;
    readonly template: () => Promise<void>;
    readonly retry: () => void;
    /** Maple's suggestions for the teacher to accept, edit or dismiss; null where no AI service is connected. */
    readonly suggest: ((what: Suggesting) => Promise<readonly Suggestion[]>) | null;
  };
}

export const CHALLENGES: readonly Choice[] = [
  { key: 'condition', label: 'Change a condition' },
  { key: 'constraint', label: 'Introduce a new constraint' },
  { key: 'resource', label: 'Remove a resource' },
  { key: 'alternative', label: 'Alternative solution' },
  { key: 'error', label: 'Identify an error' },
  { key: 'defend', label: 'Defend a decision' },
  { key: 'assumption', label: 'Challenge an assumption' },
  { key: 'compare', label: 'Compare competing solutions' },
  { key: 'context', label: 'Apply in another context' },
  { key: 'design', label: 'Design an original solution' },
];

export const PURPOSES: readonly Choice[] = [
  { key: 'regular', label: 'Regular activity' },
  { key: 'diagnostic', label: 'Diagnostic activity' },
  { key: 'practice', label: 'Guided practice' },
  { key: 'follow_up', label: 'Follow-up activity' },
  { key: 'reassessment', label: 'Independent reassessment' },
  { key: 'retention', label: 'Retention assessment' },
  { key: 'extension', label: 'Extension activity' },
  { key: 'examination', label: 'Examination practice' },
];

export const FOLLOW_UP_PURPOSES: readonly Choice[] = [
  { key: 'reassessment', label: 'Independent reassessment' },
  { key: 'transfer', label: 'Knowledge transfer' },
  { key: 'retention', label: 'Retention check' },
];

export const CATEGORIES: readonly Choice[] = [
  { key: 'remedial', label: 'Remedial' },
  { key: 'reinforcement', label: 'Reinforcement' },
  { key: 'corrective', label: 'Corrective' },
  { key: 'independent', label: 'Independent practice' },
  { key: 'transfer', label: 'Transfer' },
  { key: 'retention', label: 'Retention' },
  { key: 'enrichment', label: 'Enrichment' },
  { key: 'collaborative', label: 'Collaborative' },
];

/** What marked work can show, and what Maple then proposes for the teacher to confirm. */
export const FOLLOW_UP_RULES = [
  { key: 'understanding', label: 'Understanding below the approved level', action: 'Comprehension activity' },
  { key: 'strategy', label: 'Unsuitable strategy', action: 'Strategy practice' },
  { key: 'calculation', label: 'Calculation difficulty', action: 'Targeted exercise' },
  { key: 'reflection', label: 'Limited reflection', action: 'Error analysis' },
  { key: 'part2', label: 'Difficulty with Part 2', action: 'Changed-condition challenge' },
  { key: 'independent', label: 'Weak independent performance', action: 'Independent reassessment' },
  { key: 'repeated', label: 'Repeated difficulty', action: 'Your own intervention' },
  { key: 'proficient', label: 'Demonstrated proficiency', action: 'Retention assessment' },
] as const;

export const QUESTION_KINDS: readonly { readonly key: QuestionKind; readonly label: string }[] = [
  { key: 'text', label: 'Written answer' },
  { key: 'figures', label: 'Figures' },
  { key: 'choice', label: 'Choice, with a reason' },
];

export const labelOf = (list: readonly Choice[], key: string): string => list.find((c) => c.key === key)?.label ?? '';

export const DIFFICULTIES: readonly Choice[] = ['Foundation', 'Intermediate', 'Advanced'].map((l) => ({ key: l.toLowerCase(), label: l }));
export const PARTICIPATION: readonly Choice[] = [
  { key: 'individual', label: 'Individual' },
  { key: 'group', label: 'Group' },
];

const LONGEST = 10080;
const MAX_MARKS = 100;

/** A whole number from `min` to `max`, or null while the box is empty or wrong. */
export function whole(text: string, min: number, max: number): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
}

const NO_STEP: Step = { prompts: [], required: false, photos: true, expected: '' };

export const emptyCriterion = (id: string): Criterion => ({ id, name: '', marks: '', outcome: '', look: '', levels: { further: '', developing: '', demonstrating: '' }, part: '' });

/** A new activity: guided, as Edwin recommends for new learning, with Part 2 and the follow-up off until the teacher adds them. */
export function emptyDraft(): Draft {
  return {
    title: '',
    type: 'integration',
    classId: '',
    subject: '',
    topic: '',
    subtopic: '',
    minutes: '',
    difficulty: 'intermediate',
    participation: 'individual',
    source: NO_SOURCE,
    outcomes: [],
    skills: [],
    situation: '',
    table: null,
    tasks: [],
    evidence: [],
    guidance: {
      mode: 'guided',
      steps: {
        understand: { ...NO_STEP, prompts: ['What are you being asked to do?', 'What information matters?'], required: true },
        plan: { ...NO_STEP, prompts: ['Why have you chosen this method?'] },
        solve: NO_STEP,
        reflect: { ...NO_STEP, prompts: ['Does your answer make sense?', 'What assumptions have you made?'] },
      },
      strategies: ['table', 'parts', 'compare', 'own'],
      explainStrategy: true,
      checks: ['answered', 'reasoning', 'calculations', 'units', 'sense'],
      afterMarking: 'What would you do differently next time?',
    },
    partTwo: { on: false, title: '', challenge: 'condition', minutes: '', intro: '', change: { label: '', currency: '', from: '', to: '', per: '' }, showPercent: false, questions: [], results: [], conclusions: '', squadBefore: false },
    criteria: [],
    misconceptions: [],
    otherMethods: true,
    partMarks: true,
    settings: { purpose: 'regular', to: 'class', chosen: [], opens: '', due: '', discussion: 'after_hand_in', improve: true },
    followUp: { on: false, task: '', purpose: 'reassessment', category: 'independent', receivers: 'performance', below: '60', rules: ['calculation', 'independent'], retention: true },
  };
}

/** The criteria that count: those of Part 2 only while the activity has one. */
const counted = (d: Draft) => d.criteria.filter((c) => c.part !== 'two' || d.partTwo.on);
const marksOf = (c: Criterion) => whole(c.marks, 1, MAX_MARKS) ?? 0;

export const totalMarks = (d: Draft): number => counted(d).reduce((sum, c) => sum + marksOf(c), 0);

export interface Weight {
  readonly id: string;
  readonly name: string;
  readonly marks: number;
  readonly percent: number;
}

/** What each criterion is worth, in marks and as a share of the whole. */
export function weights(d: Draft): readonly Weight[] {
  const total = totalMarks(d);
  return counted(d).map((c) => ({ id: c.id, name: c.name || 'Unnamed criterion', marks: marksOf(c), percent: total === 0 ? 0 : Math.round((marksOf(c) / total) * 100) }));
}

export const partMarks = (d: Draft, part: Criterion['part']): number => counted(d).filter((c) => c.part === part).reduce((sum, c) => sum + marksOf(c), 0);

const several = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** The tasks with something written: a blank one is left out of the activity. */
const written = (d: Draft): readonly FormTask[] => d.tasks.filter((t) => t.text.trim());

/** What a folded step says at its right edge. */
export function stepAside(d: Draft, step: StepKey): string {
  if (step === 'understand') return several(partMarks(d, 'understand'), 'mark');
  if (step === 'plan') return several(d.guidance.strategies.length, 'strategy', 'strategies');
  if (step === 'solve') return several(written(d).length, 'task');
  return several(d.guidance.steps.reflect.prompts.length, 'prompt');
}

const amount = (text: string): number | null => (/^[\d,]*\.?\d+$/.test(text.trim()) ? Number(text.replace(/,/g, '')) : null);

/** "Transport per bag of beans rises by 50%." for the teacher; '' where there is nothing to compare. */
export function changeSays(c: Change): string {
  const [from, to] = [amount(c.from), amount(c.to)];
  if (from === null || to === null || from === 0 || from === to) return '';
  const percent = Math.round((Math.abs(to - from) / from) * 1000) / 10;
  return `${c.label.trim() || 'The figure'} ${to > from ? 'rises' : 'falls'} by ${percent}%.`;
}

/** The change as a sentence, "Transport for beans rises from UGX 10,000 to UGX 15,000 per bag."; '' until it is filled in. */
export function changeWords(c: Change): string {
  const [from, to] = [amount(c.from), amount(c.to)];
  if (from === null || to === null || !c.label.trim() || from === to) return '';
  const unit = c.currency.trim() ? `${c.currency.trim()} ` : '';
  return `${c.label.trim()} ${to > from ? 'rises' : 'falls'} from ${unit}${c.from.trim()} to ${unit}${[c.to.trim(), c.per.trim()].filter(Boolean).join(' ')}.`;
}

const THINKING: readonly { readonly name: string; readonly verbs: readonly string[] }[] = [
  { name: 'Remember', verbs: ['list', 'name', 'state', 'define', 'identify', 'label'] },
  { name: 'Understand', verbs: ['describe', 'explain', 'summarise', 'interpret', 'classify'] },
  { name: 'Apply', verbs: ['calculate', 'determine', 'solve', 'use', 'draw', 'measure', 'find', 'recalculate', 'work'] },
  { name: 'Analyse', verbs: ['compare', 'investigate', 'examine', 'analyse', 'contrast', 'organise'] },
  { name: 'Evaluate', verbs: ['recommend', 'justify', 'defend', 'judge', 'evaluate', 'decide', 'assess'] },
  { name: 'Create', verbs: ['design', 'create', 'plan', 'make', 'write', 'compose', 'build'] },
];

/** The thinking the tasks ask for, read from each task's first word. A task that starts another way is not counted. */
export function thinkingOf(tasks: readonly string[]): readonly { readonly name: string; readonly count: number }[] {
  const first = tasks.map((t) => t.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, '') ?? '');
  return THINKING.map(({ name, verbs }) => ({ name, count: first.filter((w) => verbs.includes(w)).length })).filter((k) => k.count > 0);
}

export interface FormProblem {
  readonly tab: FormTab;
  readonly says: string;
}

const LEVELS_SAID = 'say what each of the three levels looks like.';

function criterionProblems(d: Draft): string[] {
  const written = d.criteria;
  if (written.length === 0) return ['Add at least one criterion.'];
  // The Go API refuses it too: marks tied to no outcome count towards nothing.
  const untied = d.outcomes.length > 0 && written.every((c) => !c.outcome) ? [`At least one criterion must say which learning outcome it assesses, for example “${written[0].name.trim() || 'Criterion 1'}”.`] : [];
  const out = written.flatMap((c, i) => {
    const name = c.name.trim() || `Criterion ${i + 1}`;
    return [
      ...(c.name.trim() ? [] : [`${name} needs a name.`]),
      ...(whole(c.marks, 1, MAX_MARKS) === null ? [`${name}: give whole marks from 1 to ${MAX_MARKS}.`] : []),
      ...(Object.values(c.levels).every((l) => l.trim()) ? [] : [`${name}: ${LEVELS_SAID}`]),
    ];
  });
  out.push(...untied);
  const second = written.filter((c) => c.part === 'two');
  if (d.partTwo.on && second.length === 0) out.push('Give Part 2 a criterion of its own.');
  if (d.partTwo.on && second.length === written.length) out.push('Keep at least one criterion for Part 1.');
  if (!d.partTwo.on) out.push(...second.map((c) => `“${c.name}” marks a Part 2 the activity no longer has.`));
  return out;
}

const PARTS_MIN: Readonly<Record<QuestionKind, number>> = { text: 0, figures: 1, choice: 2 };

function partTwoProblems(p: PartTwo): string[] {
  if (!p.on) return [];
  return [
    ...(p.title.trim() ? [] : ['Give Part 2 a title.']),
    ...(p.intro.trim() ? [] : ['Say what changes in Part 2.']),
    ...(p.questions.some((q) => q.prompt.trim()) ? [] : ['Ask at least one question in Part 2.']),
    ...p.questions.filter((q) => q.kind !== 'text' && q.parts.length < PARTS_MIN[q.kind]).map((q) => (q.kind === 'figures' ? `“${q.prompt}” names no figure to work out.` : `“${q.prompt}” needs two answers to choose from.`)),
  ];
}

function settingsProblems(s: Settings, f: FollowUp): string[] {
  const day = (text: string, name: string) => {
    if (!text.trim()) return { day: '', wrong: [] as string[] };
    const read = parseDay(text);
    return 'day' in read ? { day: read.day, wrong: [] } : { day: '', wrong: [`Write the ${name} as DD/MM/YYYY.`] };
  };
  const [opens, due] = [day(s.opens, 'day it opens'), day(s.due, 'due date')];
  return [
    ...(s.to !== 'class' && s.chosen.length === 0 ? [s.to === 'squads' ? 'Choose at least one squad.' : 'Choose at least one learner.'] : []),
    ...opens.wrong,
    ...due.wrong,
    ...(opens.day && due.day && due.day < opens.day ? ['The due date comes after the day it opens.'] : []),
    ...(f.on && !f.task ? ['Choose the follow-up task.'] : []),
    ...(f.on && f.receivers === 'performance' && whole(f.below, 1, 100) === null ? ['Give the follow-up’s mark as a whole percentage.'] : []),
  ];
}

/** Everything missing or wrong before the activity can be published, tab by tab. */
export function problemsOf(d: Draft): readonly FormProblem[] {
  const by: readonly (readonly [FormTab, readonly string[]])[] = [
    [
      'details',
      [
        ...(d.title.trim() ? [] : ['Give the activity a title.']),
        ...(d.classId && d.subject ? [] : ['Choose the class and subject.']),
        ...(d.topic ? [] : ['Choose the topic.']),
        ...(d.outcomes.length > 0 ? [] : ['Choose at least one learning outcome.']),
        ...(d.minutes.trim() && whole(d.minutes, 10, LONGEST) === null ? ['Minutes are a whole number, 10 or more.'] : []),
        ...sourceProblems(d),
      ],
    ],
    [
      'scenario',
      [
        ...(d.situation.trim() ? [] : ['Describe the situation learners work in.']),
        ...(d.tasks.some((t) => t.text.trim()) ? [] : ['Add at least one task.']),
        ...(d.evidence.length > 0 ? [] : ['Choose the evidence learners hand in.']),
      ],
    ],
    ['part2', partTwoProblems(d.partTwo)],
    ['assessment', criterionProblems(d)],
    ['settings', settingsProblems(d.settings, d.followUp)],
  ];
  return by.flatMap(([tab, says]) => says.map((s) => ({ tab, says: s })));
}

export interface Check {
  readonly name: string;
  readonly state: 'done' | 'todo' | 'advice';
  readonly says: string;
  readonly tab: FormTab;
}

/** What Maple checks for the teacher from the form itself, with no AI: what is in place, what blocks publishing, and what is worth adding. */
export function checklist(d: Draft): readonly Check[] {
  const problems = problemsOf(d);
  const blocked = (tab: FormTab) => problems.find((p) => p.tab === tab)?.says;
  const must = (name: string, tab: FormTab, done: string): Check => {
    const why = blocked(tab);
    return { name, tab, state: why ? 'todo' : 'done', says: why ?? done };
  };
  const should = (name: string, tab: FormTab, ok: boolean, done: string, advice: string): Check => ({ name, tab, state: ok ? 'done' : 'advice', says: ok ? done : advice });
  const deep = thinkingOf(d.tasks.map((t) => t.text)).some((k) => ['Analyse', 'Evaluate', 'Create'].includes(k.name));
  const unlinked = written(d).filter((t) => !t.outcome).length;
  return [
    must('Curriculum', 'details', several(d.outcomes.length, 'learning outcome')),
    must('Situation and tasks', 'scenario', several(written(d).length, 'task')),
    should('Tasks linked to outcomes', 'scenario', unlinked === 0, 'Every task', `${several(unlinked, 'task')} not linked`),
    should('Critical thinking', 'scenario', deep, 'Included', 'No task asks learners to compare, judge or design'),
    should('Expected responses', 'guidance', d.guidance.mode === 'none' || d.guidance.steps.understand.expected.trim() !== '', 'Written', 'Write what a good answer shows'),
    must('Part 2', 'part2', d.partTwo.on ? 'Included' : 'Not used'),
    must('Assessment', 'assessment', several(totalMarks(d), 'mark')),
    should('Other methods accepted', 'assessment', d.otherMethods, 'Yes', 'A correct answer by another method earns no marks'),
    must('Assignment', 'settings', d.settings.due.trim() ? `Due ${d.settings.due.trim()}` : 'No due date'),
    should('Follow-up', 'settings', d.followUp.on, 'Included', 'Nothing checks this again later'),
  ];
}

/** What the teacher is told once the activity is published: when learners see it. */
export function publishedSays(opens: string, now = new Date()): string {
  const read = parseDay(opens);
  return 'day' in read && read.day > schoolDay(now) ? `Published. Learners see it from ${opens.trim()}.` : 'Published. Learners can see it now.';
}

export const setMode = (g: Guidance, mode: Mode): Guidance => ({ ...g, mode });

const withPrompts = (steps: Steps, step: StepKey, prompts: readonly string[]): Steps => ({ ...steps, [step]: { ...steps[step], prompts } });
function swapped<T>(list: readonly T[], at: number, by: 1 | -1): readonly T[] {
  const to = at + by;
  if (to < 0 || to >= list.length) return list;
  return list.map((x, i) => (i === at ? list[to] : i === to ? list[at] : x));
}

export const addPrompt = (steps: Steps, step: StepKey, text: string): Steps => (text.trim() ? withPrompts(steps, step, [...steps[step].prompts, text.trim()]) : steps);
/** A prompt with its words changed; one left empty goes. */
export const editPrompt = (steps: Steps, step: StepKey, at: number, text: string): Steps =>
  withPrompts(steps, step, text.trim() ? steps[step].prompts.map((p, i) => (i === at ? text.trim() : p)) : steps[step].prompts.filter((_, i) => i !== at));
export const movePrompt = (steps: Steps, step: StepKey, at: number, by: 1 | -1): Steps => withPrompts(steps, step, swapped(steps[step].prompts, at, by));

/** An id no item of the list has yet. */
export function freshId(list: readonly { readonly id: string }[], stem: string): string {
  let n = list.length + 1;
  while (list.some((x) => x.id === `${stem}${n}`)) n += 1;
  return `${stem}${n}`;
}

export const copyTask = (tasks: readonly FormTask[], at: number): readonly FormTask[] => tasks.flatMap((t, i) => (i === at ? [t, { ...t, id: freshId(tasks, 't') }] : [t]));
export const moveTask = (tasks: readonly FormTask[], at: number, by: 1 | -1): readonly FormTask[] => swapped(tasks, at, by);
export const dropTask = (tasks: readonly FormTask[], at: number): readonly FormTask[] => tasks.filter((_, i) => i !== at);
export const toggled = <T,>(list: readonly T[], item: T): readonly T[] => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
