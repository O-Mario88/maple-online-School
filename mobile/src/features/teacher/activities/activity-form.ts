/**
 * The teacher's Activity of Integration, project or practical form (docs/curriculum-cbc.md §9, parts 5a to 5c) as the
 * screen edits it, what it sends (POST/PUT /api/v1/activities/), and what is missing before it can be saved or
 * published, in the API's own words so a teacher hears the same thing either way. A project keeps its brief in
 * project-form.ts and a practical in practical-form.ts.
 * The API checks it all again against the curriculum.
 */
import type { components } from '@/lib/api/schema';
import { basesProblems, trimBases, type Basis } from '@/lib/curriculum/bases';
import { gridProblems, trimGrid, type ScoreGrid } from '@/lib/curriculum/score-grid';

import { emptyPractical, missingFromPractical, PRACTICAL_EVIDENCE, practicalFromBrief, practicalProblems, toPracticalInput, type PracticalPart } from './practical-form';
import { briefProblems, emptyProject, missingFromBrief, projectFromBrief, toProjectInput, wholeNumber, type ProjectPart } from './project-form';

export type ActivityInput = components['schemas']['ActivityInput'];
export type StaffActivity = components['schemas']['Activity'];
type EvidenceKind = components['schemas']['ActivityEvidenceKind'];
export type ActivityKind = StaffActivity['kind'];

export const EVIDENCE_KINDS: readonly EvidenceKind[] = ['written_report', 'data_calculations', 'observations', 'recommended_solution'];

/** The evidence a kind of activity may ask for; a project's milestones have their own. */
export const evidenceKindsFor = (kind: ActivityKind): readonly EvidenceKind[] => (kind === 'practical' ? PRACTICAL_EVIDENCE : EVIDENCE_KINDS);

/** The longest an activity may take, in minutes: a week. */
const MAX_MINUTES = 10080;
const MIN_MINUTES = 10;
const MAX_MARKS = 100;

export interface CriterionForm {
  name: string;
  /** The learning outcome the criterion assesses, if any; only then does its level become competency evidence. */
  outcome: number | null;
  evidence: string;
  furtherPractice: string;
  developing: string;
  demonstrating: string;
  maxMarks: string;
  /** Assesses the activity's second part. The form has no control for it; it is carried through an edit. */
  secondPart?: boolean;
  /** The step of the work it marks, as the newer form set it; this form keeps it. */
  part?: StaffActivity['rubric']['criteria'][number]['part'];
  /** What the line scores in a book report or a group project. The form has no control for it; it is carried through an edit. */
  aspect?: StaffActivity['rubric']['criteria'][number]['aspect'];
}

export interface ActivityForm {
  kind: ActivityKind;
  /** A project's brief; any other kind keeps an empty one it never sends. */
  project: ProjectPart;
  /** A practical's brief; any other kind keeps an empty one it never sends. */
  practical: PracticalPart;
  title: string;
  framing: string;
  classLevel: number | null;
  subject: number | null;
  scenario: string;
  supportingInfo: string;
  tasks: string[];
  expectedOutput: string;
  materials: string;
  minutes: string;
  evidence: EvidenceKind[];
  teacherNotes: string;
  /** A second part the learner meets after handing in. The form has no control for it; it is carried through an edit. */
  secondPart?: { prompt: string; teacherNotes: string; detail?: NonNullable<StaffActivity['second_part']>['detail'] };
  /** What the learner's activity page draws beyond the text: the situation's table and the picture. Carried through an edit too. */
  page?: { situation: StaffActivity['situation']; heroPicture: string; learningGoals: readonly string[] };
  allowRevision: boolean;
  topics: number[];
  outcomes: number[];
  elements: number[];
  rubricTitle: string;
  objective: string;
  criteria: CriterionForm[];
  /** NCDC's score grid, which only an Activity of Integration carries; null scores by Maple's levels alone. */
  scoreGrid: ScoreGrid | null;
  /** The bases of assessment an S5–S6 Activity of Integration is scored on instead of the grid; null before any. */
  bases: Basis[] | null;
  /** The construct an S5–S6 Activity of Integration assesses, one of its topics' (NR12). */
  construct: number | null;
}

/**
 * How the chosen subject is scored: whether its level assesses it by constructs (Advanced Secondary), and the ids of
 * the constructs its chosen topics count towards.
 */
export interface Scale {
  byConstructs: boolean;
  constructs: readonly number[];
}

export const LOWER_SCALE: Scale = { byConstructs: false, constructs: [] };

export const emptyCriterion = (): CriterionForm => ({ name: '', outcome: null, evidence: '', furtherPractice: '', developing: '', demonstrating: '', maxMarks: '' });

export function emptyForm(kind: ActivityKind = 'integration'): ActivityForm {
  return {
    kind,
    project: emptyProject(),
    practical: emptyPractical(),
    title: '',
    framing: '',
    classLevel: null,
    subject: null,
    scenario: '',
    supportingInfo: '',
    tasks: [''],
    expectedOutput: '',
    materials: '',
    minutes: '',
    evidence: [],
    teacherNotes: '',
    allowRevision: true,
    topics: [],
    outcomes: [],
    elements: [],
    rubricTitle: '',
    objective: '',
    criteria: [emptyCriterion()],
    scoreGrid: null,
    bases: null,
    construct: null,
  };
}

export const addCriterion = (f: ActivityForm): ActivityForm => ({ ...f, criteria: [...f.criteria, emptyCriterion()] });

const steps = (f: ActivityForm) => f.tasks.map((t) => t.trim()).filter(Boolean);

/** A criterion with nothing typed in it, like the one a new form starts with: left out rather than refused. */
const isBlank = (c: CriterionForm) =>
  c.outcome === null && [c.name, c.evidence, c.furtherPractice, c.developing, c.demonstrating, c.maxMarks].every((t) => !t.trim());

const written = (f: ActivityForm) => f.criteria.filter((c) => !isBlank(c));

/** What is missing or wrong, in the order the form shows it; empty when it can be saved (or published). */
export function formProblems(f: ActivityForm, publish: boolean, scale: Scale = LOWER_SCALE): string[] {
  const out: string[] = [];
  if (!f.title.trim()) out.push(f.kind === 'project' ? 'Give the project a title.' : f.kind === 'practical' ? 'Give the practical a title.' : 'Give the activity a title.');
  if (f.classLevel === null || f.subject === null) out.push('Choose the class and subject.');
  if (f.kind === 'project') out.push(...briefProblems(f.project), ...(publish ? unpublishableProject(f) : []));
  else if (f.kind === 'practical') out.push(...minutesProblems(f), ...practicalProblems(f.practical), ...(publish ? unpublishablePractical(f) : []));
  else out.push(...integrationProblems(f, publish));
  if (publish) out.push(...assessesNothing(f, scale));
  f.criteria.forEach((c, i) => {
    if (isBlank(c)) return;
    const n = i + 1;
    if (!c.name.trim()) out.push(`Criterion ${n} needs a name.`);
    if (![c.furtherPractice, c.developing, c.demonstrating].every((d) => d.trim())) out.push(`Criterion ${n} needs words for all three levels.`);
    if (Number.isNaN(wholeNumber(c.maxMarks, 1, MAX_MARKS))) out.push(`Criterion ${n}’s marks are a whole number from 1 to ${MAX_MARKS}.`);
    if (c.outcome !== null && !f.outcomes.includes(c.outcome)) out.push(`Criterion ${n} assesses an outcome the activity doesn’t list.`);
  });
  if (f.kind === 'integration') out.push(...scaleProblems(f, publish, scale));
  return out;
}

/** Published work assesses a learning outcome, or its marks count towards nothing (assessesOutcome on the Go API). */
function assessesNothing(f: ActivityForm, scale: Scale): string[] {
  const criteria = written(f);
  if (criteria.length === 0) return ['Add at least one rubric criterion.'];
  if ((f.kind === 'integration' && scale.byConstructs) || criteria.some((c) => c.outcome !== null)) return [];
  return [f.outcomes.length === 0 ? 'Choose the learning outcome this work assesses.' : `At least one criterion must say which learning outcome it assesses, for example “${criteria[0].name.trim()}”.`];
}

/** An Advanced Secondary Activity of Integration's bases and construct, or a Lower Secondary one's grid. */
function scaleProblems(f: ActivityForm, publish: boolean, scale: Scale): string[] {
  if (!scale.byConstructs) return f.scoreGrid ? gridProblems(f.scoreGrid) : [];
  const bases = f.bases ?? [];
  if (bases.length === 0) return publish ? ['Give the activity its bases of assessment before publishing it.'] : [];
  const out: string[] = [];
  if (f.construct !== null && !scale.constructs.includes(f.construct)) out.push('Choose a construct of the activity’s topics.');
  else if (publish && f.construct === null && scale.constructs.length > 0) out.push('Choose the construct this activity assesses.');
  return [...out, ...basesProblems(bases)];
}

const minutesProblems = (f: ActivityForm) =>
  Number.isNaN(wholeNumber(f.minutes, MIN_MINUTES, MAX_MINUTES)) ? [`Minutes are a whole number from ${MIN_MINUTES} to ${MAX_MINUTES}.`] : [];

function integrationProblems(f: ActivityForm, publish: boolean): string[] {
  const out = minutesProblems(f);
  if (!publish) return out;
  if (!f.scenario.trim()) out.push('Describe the situation learners work in.');
  if (steps(f).length === 0) out.push('Add at least one step.');
  if (f.evidence.length === 0) out.push('Choose the evidence learners hand in.');
  if (f.topics.length === 0) out.push('Choose at least one topic.');
  return out;
}

/** What a published project lacks, in the API's order (publishableProject). */
function unpublishableProject(f: ActivityForm): string[] {
  const missing = missingFromBrief(f.project);
  return [
    f.scenario.trim() ? null : 'Describe the problem the project addresses.',
    missing.objectives,
    f.expectedOutput.trim() ? null : 'Say what the project delivers.',
    missing.weeks,
    missing.milestones,
    f.topics.length === 0 ? 'Choose at least one topic.' : null,
  ].filter((p): p is string => p !== null);
}

/** What a published practical lacks, in the API's order (publishablePractical). */
function unpublishablePractical(f: ActivityForm): string[] {
  const missing = missingFromPractical(f.practical);
  return [
    missing.objectives,
    f.materials.trim() ? null : 'List the materials learners need.',
    missing.safety,
    steps(f).length === 0 ? 'Add at least one procedure step.' : null,
    f.evidence.length === 0 ? 'Choose what learners record.' : null,
    f.topics.length === 0 ? 'Choose at least one topic.' : null,
  ].filter((p): p is string => p !== null);
}

/**
 * What the API reads. Call it once formProblems is empty. A project sends its brief and no steps, evidence or minutes;
 * a practical sends its brief beside its procedure (the steps) and what learners record.
 */
export function toActivityInput(f: ActivityForm, publish: boolean, school: number | null, scale: Scale = LOWER_SCALE): ActivityInput {
  const project = f.kind === 'project';
  const integration = f.kind === 'integration';
  const onBases = integration && scale.byConstructs;
  return {
    kind: f.kind,
    project: project ? toProjectInput(f.project) : null,
    practical: f.kind === 'practical' ? toPracticalInput(f.practical) : null,
    school_id: school,
    title: f.title.trim(),
    framing: f.framing.trim(),
    class_level_id: f.classLevel ?? 0,
    subject_id: f.subject ?? 0,
    scenario: f.scenario.trim(),
    supporting_info: f.supportingInfo.trim(),
    tasks: project ? [] : steps(f),
    expected_output: f.expectedOutput.trim(),
    materials: f.materials.trim(),
    minutes: project ? null : wholeNumber(f.minutes, MIN_MINUTES, MAX_MINUTES),
    evidence_kinds: project ? [] : f.evidence,
    teacher_notes: f.teacherNotes.trim(),
    allow_revision: f.allowRevision,
    topic_ids: f.topics,
    competency_ids: f.outcomes,
    element_ids: f.elements,
    construct_id: onBases ? f.construct : null,
    ...(f.secondPart && !project
      ? { second_part: { prompt: f.secondPart.prompt, teacher_notes: f.secondPart.teacherNotes, ...(f.secondPart.detail ? { detail: f.secondPart.detail } : {}) } }
      : {}),
    ...(f.page?.situation ? { situation: f.page.situation } : {}),
    ...(f.page?.heroPicture ? { hero_picture: f.page.heroPicture } : {}),
    ...(f.page?.learningGoals.length ? { learning_goals: [...f.page.learningGoals] } : {}),
    rubric: {
      title: f.rubricTitle.trim(),
      objective: f.objective.trim(),
      criteria: written(f).map((c) => ({
        name: c.name.trim(),
        competency_id: c.outcome,
        evidence: c.evidence.trim(),
        descriptors: { further_practice: c.furtherPractice.trim(), developing: c.developing.trim(), demonstrating: c.demonstrating.trim() },
        max_marks: wholeNumber(c.maxMarks, 1, MAX_MARKS),
        ...(c.secondPart ? { second_part: true } : {}),
        ...(c.part ? { part: c.part } : {}),
        ...(c.aspect ? { aspect: c.aspect } : {}),
      })),
      score_grid: integration && !scale.byConstructs && f.scoreGrid ? trimGrid(f.scoreGrid) : null,
      bases: onBases && f.bases ? trimBases(f.bases) : [],
    },
    publish,
  };
}

type Loadable = Pick<
  StaffActivity,
  | 'kind'
  | 'project'
  | 'practical'
  | 'title'
  | 'framing'
  | 'class_level_id'
  | 'subject_id'
  | 'scenario'
  | 'supporting_info'
  | 'tasks'
  | 'expected_output'
  | 'materials'
  | 'minutes'
  | 'evidence_kinds'
  | 'teacher_notes'
  | 'allow_revision'
  | 'topics'
  | 'outcomes'
  | 'elements'
  | 'rubric'
  | 'construct'
> & { second_part?: StaffActivity['second_part']; situation?: StaffActivity['situation']; hero_picture?: string; learning_goals?: readonly string[] };

/** A saved activity back in the form, to edit a draft. */
export function formFromActivity(a: Loadable): ActivityForm {
  return {
    kind: a.kind,
    project: a.project ? projectFromBrief(a.project) : emptyProject(),
    practical: a.practical ? practicalFromBrief(a.practical) : emptyPractical(),
    title: a.title,
    framing: a.framing,
    classLevel: a.class_level_id,
    subject: a.subject_id,
    scenario: a.scenario,
    supportingInfo: a.supporting_info,
    tasks: a.tasks.length > 0 ? [...a.tasks] : [''],
    expectedOutput: a.expected_output,
    materials: a.materials,
    minutes: a.minutes === null ? '' : String(a.minutes),
    evidence: [...a.evidence_kinds],
    teacherNotes: a.teacher_notes,
    ...(a.second_part
      ? { secondPart: { prompt: a.second_part.prompt, teacherNotes: a.second_part.teacher_notes, ...(a.second_part.detail ? { detail: a.second_part.detail } : {}) } }
      : {}),
    ...(a.situation || a.hero_picture || a.learning_goals?.length
      ? { page: { situation: a.situation ?? null, heroPicture: a.hero_picture ?? '', learningGoals: a.learning_goals ?? [] } }
      : {}),
    allowRevision: a.allow_revision,
    topics: a.topics.map((t) => t.id),
    outcomes: a.outcomes.map((o) => o.id),
    elements: a.elements.map((e) => e.id),
    rubricTitle: a.rubric.title,
    objective: a.rubric.objective,
    criteria: a.rubric.criteria.map((c) => ({
      name: c.name,
      outcome: c.competency_id,
      evidence: c.evidence,
      furtherPractice: c.descriptors.further_practice,
      developing: c.descriptors.developing,
      demonstrating: c.descriptors.demonstrating,
      maxMarks: c.max_marks === null ? '' : String(c.max_marks),
      ...(c.second_part ? { secondPart: true } : {}),
      ...(c.part ? { part: c.part } : {}),
      ...(c.aspect ? { aspect: c.aspect } : {}),
    })),
    scoreGrid: a.rubric.score_grid ?? null,
    bases: a.rubric.bases.length > 0 ? a.rubric.bases.map((b) => ({ ...b })) : null,
    construct: a.construct?.id ?? null,
  };
}
