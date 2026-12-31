/**
 * The learner's activity page (Edwin's design of 24 Dec 2026): what the page is given, and its rules. One activity is
 * read across five tabs: the activity itself in four steps, a second part that opens once the first is handed in,
 * the study squad's discussion, the marked result, and the follow-up. The Go API answers in this shape through
 * activity-live.ts, and the design build's sample through activity-sample.ts, so the page is the same one.
 */
import type { Picture } from '@/components/picture';
import type { IconName } from '@/lib/icons';

export type PageTab = 'activity' | 'part2' | 'discussion' | 'results' | 'followup';
export type TabState = 'open' | 'locked' | 'done';
/** The four steps of the learner's work, in order. The Go API holds the same list (testdata/work_keys.json). */
export const STEP_KEYS = ['understand', 'plan', 'solve', 'reflect'] as const;
export type StepKey = (typeof STEP_KEYS)[number];

/**
 * The longest each box may be, in characters, and how many plan steps and changes of approach are kept. The Go API
 * refuses more (the same file tests both), so the boxes stop the learner there instead of a failed save.
 */
export const WORK_LIMITS = {
  understand: 1500,
  planText: 1000,
  planStep: 150,
  planSteps: 10,
  answer: 2000,
  changeText: 500,
  changes: 10,
  reflect: 600,
  secondText: 2000,
  figure: 40,
} as const;
export type StepState = 'done' | 'current' | 'upcoming';
export type WorkStatus = 'not_started' | 'in_progress' | 'submitted' | 'returned' | 'assessed';
export type Tone = 'good' | 'warning' | 'neutral';

/** A cell of the situation's table: money the page can write with or without its currency, or plain words. */
export type Cell = { readonly amount: number; readonly currency: string } | { readonly text: string };

export interface SituationTable {
  readonly title: string;
  readonly columns: readonly { readonly label: string; readonly picture: Picture | null }[];
  /** `short` is the row's name in the narrow copy beside Part 2. */
  readonly rows: readonly { readonly label: string; readonly short: string; readonly cells: readonly Cell[] }[];
}

/** The situation and what the task needs; each part is '' where the activity leaves it out. */
export interface Situation {
  readonly text: string;
  readonly table: SituationTable | null;
  /** The facts the learner works from. */
  readonly given: string;
  /** What they hand in. */
  readonly output: string;
  readonly materials: string;
  /** The book or video the activity is on, and the part of it to use; null where it is on none. */
  readonly source?: ActivitySource | null;
}

export interface ActivitySource {
  readonly kind: 'book' | 'video';
  /** "6. Business Arithmetic, pages 112 to 124"; '' for all of it. */
  readonly part: string;
  readonly resource: TaskResource;
}

/** "6. Business Arithmetic, pages 112 to 124": which part of a book or video, in words. */
export function partWords(kind: ActivitySource['kind'], chapter: string, from: number | null, to: number | null): string {
  const one = kind === 'book' ? 'page' : 'minute';
  const place = from === null || to === null ? '' : from === to ? `${one} ${from}` : `${one}s ${from} to ${to}`;
  return [chapter.trim(), place].filter(Boolean).join(', ');
}

export interface Person {
  readonly name: string;
  readonly role: string;
  readonly face: Picture | null;
}

export interface SquadCard {
  readonly slug: string;
  readonly name: string;
  readonly members: number;
  readonly faces: readonly (Picture | null)[];
  readonly optional: boolean;
}

export interface WorkStep {
  readonly key: StepKey;
  readonly label: string;
  /** The teacher's own prompt for the step, when they wrote one. */
  readonly prompt: string;
}

export const STRATEGIES = [
  { key: 'table', label: 'Make a table', hint: 'Organise and compare information', icon: 'columns' },
  { key: 'diagram', label: 'Draw a diagram', hint: 'Represent the problem visually', icon: 'setSquare' },
  { key: 'parts', label: 'Break it into parts', hint: 'Solve smaller sections', icon: 'puzzle' },
  { key: 'backwards', label: 'Work backwards', hint: 'Start from the desired outcome', icon: 'undo' },
  { key: 'formula', label: 'Use a formula', hint: 'Apply a mathematical relationship', icon: 'sigma' },
  { key: 'compare', label: 'Compare alternatives', hint: 'Investigate different options', icon: 'balance' },
  { key: 'simpler', label: 'Try a simpler example', hint: 'Explore a smaller version', icon: 'sprout' },
  { key: 'own', label: 'My own strategy', hint: 'Develop an independent approach', icon: 'bulb' },
] as const satisfies readonly { key: string; label: string; hint: string; icon: IconName }[];
export type StrategyKey = (typeof STRATEGIES)[number]['key'];

export const CHECKS = [
  { key: 'answered', label: 'I have answered all required questions.' },
  { key: 'reasoning', label: 'I have explained my reasoning.' },
  { key: 'calculations', label: 'I have checked my calculations.' },
  { key: 'units', label: 'I have included the appropriate units.' },
  { key: 'sense', label: 'I have checked whether my answer makes sense.' },
] as const;
export type CheckKey = (typeof CHECKS)[number]['key'];

/** What the learner is asked before handing in; the reflection after marking is the teacher's question. */
export const REFLECT_BEFORE = [
  { key: 'sense', label: 'Does your answer make sense?', placeholder: 'Say how you know…' },
  { key: 'assumptions', label: 'What assumptions have you made?', placeholder: 'Anything you took for granted…' },
  { key: 'evidence', label: 'What evidence supports your conclusion?', placeholder: 'Point to your figures…' },
  { key: 'prediction', label: 'Has your original prediction changed?', placeholder: 'Compare with what you expected…' },
] as const;
export type ReflectKey = (typeof REFLECT_BEFORE)[number]['key'];

/** What a teacher's guidance puts on the page, beyond each step's prompt. */
/** The boxes files go with: what the learner noted down, their answers in either part, and the squad's discussion. */
export type FileBox = 'information' | 'answers' | 'discussion';

export interface Support {
  /** Examination conditions: the boxes give no hints and nothing suggests another approach. */
  readonly exam?: boolean;
  /** The prompts stay folded until the learner opens them. */
  readonly folded: boolean;
  /** The strategies Plan offers; none asks the learner to find one unaided. */
  readonly strategies: readonly StrategyKey[];
  /** A chosen strategy needs its reason before hand-in. */
  readonly explainStrategy: boolean;
  readonly checks: readonly CheckKey[];
  /** One for each task in order, '' for none. */
  readonly taskPrompts: readonly string[];
  /** The steps that need a response before hand-in; the answers to the tasks always do. */
  readonly required: readonly StepKey[];
  /** The boxes the learner may put files with. */
  readonly files: readonly FileBox[];
}

/** Work whose teacher wrote no guidance in detail: everything on offer, and only what is asked needed beside the answers. */
export const FULL_SUPPORT: Support = { folded: false, strategies: STRATEGIES.map((s) => s.key), explainStrategy: false, checks: CHECKS.map((c) => c.key), taskPrompts: [], required: ['understand'], files: ['information', 'answers'] };

/** The boxes open to files, from the steps the teacher allows notebook photos on. The answers of both parts are the Solve step's. */
export function fileBoxes(allowed: (step: StepKey) => boolean): FileBox[] {
  return [...(allowed('understand') ? (['information'] as const) : []), ...(allowed('solve') ? (['answers'] as const) : [])];
}

/** Whether the learner may put files with a box, named as WorkFile names it ("task:2"). */
export function takesFiles(support: Support, where: string): boolean {
  const box: FileBox = where === 'information' || where === 'discussion' ? where : 'answers';
  return support.files.includes(box);
}

/** The questions a step's own boxes already ask. */
const ASKED: Readonly<Record<StepKey, readonly string[]>> = {
  understand: ['What are you being asked to do?', 'What information matters?'],
  plan: ['Why have you chosen this approach?', 'What do you expect to find?'],
  solve: [],
  reflect: REFLECT_BEFORE.map((q) => q.label),
};

/** A step's prompts as one line, without those its boxes ask in the same words. */
export const promptLine = (step: StepKey, prompts: readonly string[]): string => prompts.filter((p) => !ASKED[step].includes(p.trim())).join(' ');

/** A change of approach the learner recorded while solving. It is never marked down. */
export interface StrategyChange {
  readonly notWorking: string;
  readonly strategy: StrategyKey;
  readonly why: string;
}

export interface WorkDraft {
  /** The step the learner is on. */
  readonly step: StepKey;
  readonly understand: { readonly task: string; readonly information: string };
  readonly plan: { readonly strategies: readonly StrategyKey[]; readonly why: string; readonly steps: readonly string[]; readonly prediction: string };
  readonly solve: { readonly answers: readonly string[]; readonly changes: readonly StrategyChange[]; readonly checks: readonly CheckKey[] };
  readonly reflect: Readonly<Partial<Record<ReflectKey, string>>>;
}

export type Question =
  | { readonly kind: 'text'; readonly prompt: string; readonly placeholder: string }
  | { readonly kind: 'figures'; readonly prompt: string; readonly fields: readonly { readonly key: string; readonly label: string }[] }
  | { readonly kind: 'choice'; readonly prompt: string; readonly options: readonly string[]; readonly placeholder: string };

export interface Answer {
  readonly text?: string;
  readonly figures?: Readonly<Record<string, string>>;
  readonly choice?: string;
}

/** Something of the library a learner opens while doing a task. */
export interface TaskResource {
  readonly title: string;
  /** Where it opens; '' where it only shows its name, as in a preview. */
  readonly href: string;
}

export interface PartTwo {
  readonly title: string;
  readonly intro: string;
  /** The condition that changed, when it is one figure of the situation. */
  readonly change: { readonly picture: Picture | null; readonly label: string; readonly currency: string; readonly from: number; readonly to: number; /** Whether the page works the change out as a percentage; the teacher may leave that to the learner. */ readonly showPercent: boolean } | null;
  readonly heading: string;
  readonly questions: readonly Question[];
  readonly answers: readonly Answer[];
  readonly handedIn: boolean;
  /** The note under the narrow copy of the situation's table. */
  readonly tableNote: string;
}

export interface Message {
  readonly id: number;
  readonly author: string;
  readonly face: Picture | null;
  readonly teacher: boolean;
  readonly time: string;
  readonly text: string;
  readonly file: { readonly name: string; readonly href: string } | null;
  readonly replies: readonly Message[];
}

export interface Discussion {
  /** Why the squad's discussion is closed for this learner, or nothing when it is open. */
  readonly closed: string;
  /** Why the learner may read the discussion but not write in it, or nothing when they may write. */
  readonly writeClosed: string;
  /** Said in place of an open thread that is not read yet, or could not be read (then with a way to try again). */
  readonly waiting: { readonly text: string; readonly retry: (() => void) | null } | null;
  readonly online: number;
  readonly pinned: { readonly by: string; readonly face: Picture | null; readonly text: string } | null;
  readonly messages: readonly Message[];
  /** online is null where nobody can say whether a member is online. */
  readonly members: readonly { readonly name: string; readonly face: Picture | null; readonly online: boolean | null }[];
  readonly live: { readonly provider: string; readonly state: string; readonly title: string; readonly time: string; readonly href: string } | null;
  readonly resources: readonly { readonly icon: IconName; readonly title: string; readonly href: string }[];
  readonly nextStep: string;
}

export interface Results {
  /** The marks given out of the marks carried; both null where the work was marked by level alone. */
  readonly score: number | null;
  readonly max: number | null;
  /** Each criterion: its marks where it carries them and was given them, the level reached, and the teacher's note. */
  readonly breakdown: readonly { readonly name: string; readonly marks: number | null; readonly max: number | null; readonly level: string; readonly note: string }[];
  readonly review: { readonly title: string; readonly context: string; readonly line: string } | null;
  readonly feedback: string;
  readonly reflectionPrompt: string;
  readonly reflection: string;
  readonly upNext: { readonly title: string; readonly meta: string } | null;
}

export type PlanItemState = 'completed' | 'next' | 'locked' | 'open';

export interface PlanItem {
  readonly id: number;
  readonly icon: IconName;
  readonly thumb: Picture | null;
  readonly title: string;
  readonly meta: string;
  readonly note: string;
  readonly state: PlanItemState;
  /** The button on the item that is next, and why a locked one is closed. */
  readonly action: string;
  readonly lockedText: string;
  readonly href: string;
  /** The study recommendation that set it, which the learner's opening and reports are told on; none for a task. */
  readonly study?: number;
}

export interface FollowUp {
  readonly focus: string;
  readonly items: readonly PlanItem[];
  readonly extras: readonly { readonly id: number; readonly thumb: Picture | null; readonly title: string; readonly meta: string; readonly href: string }[];
  readonly independentCheck: string;
  readonly skill: { readonly name: string; readonly level: string } | null;
  readonly guidance: string;
}

/** A file the learner attached, and the box it belongs to: "information", "task:2" or "part2:1". */
export interface WorkFile {
  readonly id: number;
  readonly where: string;
  readonly name: string;
  /** Where it opens on the Go API; '' in a preview, where it does not open. */
  readonly path: string;
}

export interface ActivityView {
  readonly ref: string;
  readonly subjectKey: string;
  readonly subject: string;
  /** "Activity of Integration" and "Senior 1 Mathematics", the line above the title. */
  readonly kind: string;
  readonly level: string;
  readonly title: string;
  readonly topic: string;
  readonly minutes: number | null;
  readonly marks: number | null;
  readonly dueAt: string | null;
  readonly art: Picture | null;
  readonly status: WorkStatus;
  /** Whether the first part can still be written. */
  readonly editable: boolean;
  readonly savedAt: string | null;
  readonly situation: Situation;
  readonly outcomes: readonly string[];
  readonly criteria: readonly { readonly name: string; readonly marks: number | null; readonly look: string }[];
  readonly steps: readonly WorkStep[];
  readonly support: Support;
  readonly tasks: readonly string[];
  /** The library item each task in order carries, null for none. */
  readonly taskResources: readonly (TaskResource | null)[];
  readonly draft: WorkDraft;
  readonly files: readonly WorkFile[];
  readonly partOneIn: boolean;
  /** Whether the activity has a second part at all; what it asks arrives only once the first part is in. */
  readonly hasPartTwo: boolean;
  readonly partTwo: PartTwo | null;
  readonly teacher: Person | null;
  readonly squad: SquadCard | null;
  readonly discussion: Discussion | null;
  readonly results: Results | null;
  readonly followUp: FollowUp | null;
}

/** What the page can do. Each settles when the server has answered, and rejects with a message to show. */
export interface ActivityActions {
  readonly save: (draft: WorkDraft) => Promise<void>;
  readonly handIn: (draft: WorkDraft) => Promise<void>;
  readonly savePartTwo: (answers: readonly Answer[]) => Promise<void>;
  readonly handInPartTwo: (answers: readonly Answer[]) => Promise<void>;
  readonly reflect: (text: string) => Promise<void>;
  readonly post: (text: string, replyTo: number | null) => Promise<void>;
  /** Pick a file or take a photo for one of the page's boxes; absent where files cannot be kept yet. */
  readonly attach: ((where: string, from: 'file' | 'camera', sending: () => void) => Promise<void>) | null;
  readonly removeFile: (id: number) => Promise<void>;
  /** Open a file of the work; absent in a preview, whose files are names only. */
  readonly openFile: ((file: WorkFile) => Promise<void>) | null;
  /** Report a problem in the squad's discussion to the class's teacher; absent where nobody would be told. */
  readonly reportProblem: ((reason: string) => Promise<void>) | null;
  /** Tell the teacher a follow-up resource cannot be opened; absent where nobody would be told. */
  readonly reportResource: ((title: string, why: string) => Promise<void>) | null;
  /** The learner opened something their teacher set them to study, by its study recommendation. */
  readonly openedStudy: (study: number) => void;
  /** Where Ask teacher goes; nothing when the learner has no teacher to write to. */
  readonly teacherHref: string;
}

export interface TabInfo {
  readonly key: PageTab;
  readonly label: string;
  readonly state: TabState;
}

type Gate = Pick<ActivityView, 'status' | 'partOneIn' | 'hasPartTwo' | 'partTwo' | 'squad' | 'results' | 'followUp'>;

/** Whether the first part is with the teacher or marked, and not returned to be improved. */
export function partOneDone(view: Pick<ActivityView, 'status' | 'partOneIn'>): boolean {
  return view.partOneIn && view.status !== 'returned';
}

/** The tabs an activity has and which of them are open: each opens at its own release point. */
export function tabsOf(view: Gate): TabInfo[] {
  const marked = view.status === 'assessed' || view.status === 'returned';
  const tabs: (TabInfo | null)[] = [
    { key: 'activity', label: 'Activity', state: partOneDone(view) ? 'done' : 'open' },
    view.hasPartTwo ? { key: 'part2', label: 'Part 2', state: !view.partOneIn || !view.partTwo ? 'locked' : view.partTwo.handedIn ? 'done' : 'open' } : null,
    view.squad ? { key: 'discussion', label: 'Discussion', state: 'open' } : null,
    { key: 'results', label: 'Results & Feedback', state: marked && view.results ? 'open' : 'locked' },
    { key: 'followup', label: 'Follow-up', state: view.status === 'assessed' && view.followUp ? 'open' : 'locked' },
  ];
  return tabs.filter((t): t is TabInfo => t !== null);
}

/** Whether every part the activity has is with the teacher. */
function allIn(view: Gate): boolean {
  return view.partOneIn && (!view.hasPartTwo || view.partTwo?.handedIn === true);
}

export function heroStatus(view: Gate): { label: string; tone: Tone } {
  if (view.status === 'assessed') return { label: 'Assessed', tone: 'good' };
  if (view.status === 'returned') return { label: 'Returned for improvement', tone: 'warning' };
  if (view.status === 'not_started') return { label: 'Not started', tone: 'neutral' };
  return allIn(view) ? { label: 'Submitted', tone: 'good' } : { label: 'In progress', tone: 'warning' };
}

/**
 * How each step is drawn. `reached` is the furthest step the learner has got to and `showing` the one on screen:
 * steps before the furthest are done, the one on screen is current, and once the work is handed in all are done.
 */
export function stepStates(steps: readonly StepKey[], reached: StepKey, showing: StepKey = reached, handedIn = false): StepState[] {
  if (handedIn) return steps.map(() => 'done');
  const far = Math.max(0, steps.indexOf(reached));
  const at = Math.max(0, steps.indexOf(showing));
  return steps.map((_, i) => (i === at ? 'current' : i < far ? 'done' : 'upcoming'));
}

export function stepProgress(steps: readonly StepKey[], current: StepKey): { number: number; total: number; percent: number } {
  const number = Math.max(0, steps.indexOf(current)) + 1;
  return { number, total: steps.length, percent: steps.length ? Math.round((number / steps.length) * 100) : 0 };
}

const grouped = (n: number): string => Math.round(n).toLocaleString('en-US');

/** "UGX 80,000", or "80,000" in the narrow table whose note names the currency. */
export function cellText(cell: Cell, short = false): string {
  if ('text' in cell) return cell.text;
  return short ? grouped(cell.amount) : `${cell.currency} ${grouped(cell.amount)}`;
}

export function money(amount: number, currency: string): string {
  return `${currency} ${grouped(amount)}`;
}

/** "+50%" for a figure that rose by half; nothing when there was nothing to start from. */
export function changeDelta(from: number, to: number): string {
  if (from <= 0) return '';
  const change = Math.round(((to - from) / from) * 100);
  return `${change < 0 ? '−' : '+'}${Math.abs(change)}%`;
}

export function percentOf(score: number, max: number): number {
  return max > 0 ? Math.round((score / max) * 100) : 0;
}

export function markTone(marks: number, max: number): Tone {
  return marks >= max ? 'good' : 'warning';
}

/** The address of a learner's activity page: the subject as the API names it ("class-49") and the activity's id. */
export function activityPageHref(subject: string, activity: number): string {
  return `/learn/assignments/activity/${subject}/${activity}`;
}

/** The score as it is drawn, or nothing where the work carries no score (marked by level alone). */
export function scoreOf(results: Pick<Results, 'score' | 'max'>): { score: number; max: number; percent: number } | null {
  const { score, max } = results;
  return score === null || max === null ? null : { score, max, percent: percentOf(score, max) };
}

/** A criterion's chip: its marks where it was given them, otherwise the level the teacher gave. */
export function rowChip(row: Results['breakdown'][number]): { label: string; tone: Tone } {
  if (row.marks !== null && row.max !== null) return { label: `${row.marks}/${row.max}`, tone: markTone(row.marks, row.max) };
  return { label: row.level, tone: levelTone(row.level) };
}

/** Green only for the top level; "Developing" and "Further practice recommended" are still to be worked on. */
export function levelTone(level: string): Tone {
  return /^(developing|further)/i.test(level) ? 'warning' : 'good';
}

export function planCount(items: readonly Pick<PlanItem, 'state'>[]): { done: number; total: number; percent: number } {
  const done = items.filter((i) => i.state === 'completed').length;
  return { done, total: items.length, percent: percentOf(done, items.length) };
}

export function emptyDraft(tasks: number): WorkDraft {
  return {
    step: 'understand',
    understand: { task: '', information: '' },
    plan: { strategies: [], why: '', steps: [''], prediction: '' },
    solve: { answers: Array.from({ length: tasks }, () => ''), changes: [], checks: [] },
    reflect: {},
  };
}

/** What the first part still needs before it can be handed in, in the learner's words. */
export function missingForHandIn(draft: WorkDraft, support: Support = FULL_SUPPORT, files: readonly WorkFile[] = []): string[] {
  const { plan, understand, solve, reflect } = draft;
  const needs = (step: StepKey) => support.required.includes(step);
  const planned = plan.strategies.length > 0 || [plan.why, plan.prediction, ...plan.steps].some((t) => t.trim());
  return [
    ...(needs('understand') && !understand.task.trim() ? ['what you are being asked to do'] : []),
    ...(needs('plan') && !planned ? ['your plan'] : []),
    ...(support.explainStrategy && plan.strategies.length > 0 && !plan.why.trim() ? ['why you chose your strategy'] : []),
    ...solve.answers.flatMap((a, i) => (a.trim() || files.some((f) => f.where === `task:${i + 1}`) ? [] : [`your answer to task ${i + 1}`])),
    ...(needs('reflect') && !Object.values(reflect).some((t) => t?.trim()) ? ['an answer to one Reflect question'] : []),
  ];
}

/** The questions the learner may leave blank and has, in the page's own words, so they can go back before handing in. */
export function leftBlank({ understand, plan, reflect }: WorkDraft, steps: readonly StepKey[], files: readonly WorkFile[] = []): string[] {
  const [task, information] = ASKED.understand;
  const [why, prediction] = ASKED.plan;
  const boxes: readonly (readonly [StepKey, string, string | undefined])[] = [
    ['understand', task, understand.task],
    ['understand', information, files.some((f) => f.where === 'information') ? 'a file' : understand.information],
    ['plan', why, plan.why],
    ['plan', prediction, plan.prediction],
    ...REFLECT_BEFORE.map((q) => ['reflect', q.label, reflect[q.key]] as const),
  ];
  return boxes.filter(([step, , said]) => steps.includes(step) && !said?.trim()).map(([, label]) => label);
}

export interface TimelineRow {
  readonly label: string;
  readonly text: string;
  readonly state: 'done' | 'current' | 'locked';
}

/** Where the two parts and the result stand, beside Part 2. */
export function partTimeline(view: Gate): TimelineRow[] {
  const twoIn = view.partTwo?.handedIn === true;
  const marked = view.status === 'assessed' || view.status === 'returned';
  return [
    { label: 'Part 1', text: view.status === 'returned' ? 'To improve' : view.partOneIn ? 'Submitted' : 'In progress', state: partOneDone(view) ? 'done' : 'current' },
    { label: 'Part 2', text: twoIn ? 'Submitted' : 'In progress', state: twoIn ? 'done' : view.partOneIn ? 'current' : 'locked' },
    { label: 'Results', text: marked ? 'Ready' : twoIn ? 'Awaiting marking' : 'Awaiting submission', state: marked ? 'done' : 'locked' },
  ];
}
