/**
 * A project's brief as Create Assignment edits it (docs/curriculum-cbc.md §9, part 5b): the kind of project, who
 * carries it out, its objectives, duration, safety notes, the reflection it asks for, whether a proposal comes first,
 * and its milestones. The problem, background, deliverable and resources are the activity's own fields. It checks
 * what the API checks, in the API's words.
 */
import type { components } from '@/lib/api/schema';

export type ProjectType = components['schemas']['ProjectType'];
export type MilestoneEvidence = components['schemas']['ProjectMilestoneEvidence'];
type BriefInput = components['schemas']['ProjectBriefInput'];
type Brief = components['schemas']['ProjectBrief'];

export const PROJECT_TYPE_LABELS: Readonly<Record<ProjectType, string>> = {
  research: 'Research',
  community: 'Community',
  scientific_investigation: 'Scientific investigation',
  entrepreneurship: 'Entrepreneurship',
  agricultural: 'Agricultural',
  technology_design: 'Technology and design',
  creative_arts: 'Creative arts',
  environmental: 'Environmental',
};
export const PROJECT_TYPES = Object.keys(PROJECT_TYPE_LABELS) as ProjectType[];

/** Photographs, sketches and video wait for uploads; until then a team describes them in words. */
export const MILESTONE_EVIDENCE_LABELS: Readonly<Record<MilestoneEvidence, string>> = {
  research_notes: 'Research notes',
  observation_records: 'Observation records',
  design_description: 'Design description',
  data_calculations: 'Data tables and calculations',
  progress_report: 'Progress report',
  presentation_notes: 'Presentation notes',
};
export const MILESTONE_EVIDENCE = Object.keys(MILESTONE_EVIDENCE_LABELS) as MilestoneEvidence[];

export const MAX_OBJECTIVES = 8;
export const MAX_MILESTONES = 12;
const GROUP = { min: 2, max: 8 };
const WEEKS = { min: 1, max: 40 };

export interface MilestoneForm {
  title: string;
  description: string;
  evidence: MilestoneEvidence;
  /** YYYY-MM-DD, or "" for none. */
  dueOn: string;
}

export interface ProjectPart {
  /** The open question the project answers, first of the Project-Based Learning standards (pbl-standards.ts). */
  drivingQuestion: string;
  type: ProjectType | null;
  grouping: 'individual' | 'group';
  groupSize: string;
  objectives: string[];
  weeks: string;
  safety: string;
  reflectionPrompt: string;
  /** What every member answers for themselves once the final report is in; "" for no defence. */
  defenceQuestion: string;
  /** What each member of a group answers alone first. No box shows it yet: it is carried through an edit unchanged. */
  firstQuestion: string;
  proposalRequired: boolean;
  milestones: MilestoneForm[];
}

export const emptyMilestone = (): MilestoneForm => ({ title: '', description: '', evidence: 'research_notes', dueOn: '' });

export function emptyProject(): ProjectPart {
  return {
    drivingQuestion: '',
    type: null,
    grouping: 'individual',
    groupSize: '',
    objectives: [''],
    weeks: '',
    safety: '',
    reflectionPrompt: '',
    defenceQuestion: '',
    firstQuestion: '',
    proposalRequired: true,
    milestones: [emptyMilestone()],
  };
}

/** A whole number in [min, max] from what was typed, null for nothing, NaN for anything else. */
export function wholeNumber(raw: string, min: number, max: number): number | null {
  const text = raw.trim();
  if (!text) return null;
  const n = Number(text);
  return /^\d+$/.test(text) && n >= min && n <= max ? n : Number.NaN;
}

/** A real calendar day written YYYY-MM-DD (so 2027-02-30 is refused). */
function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const day = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === text;
}

/** A milestone with nothing typed in it, like the one a new form starts with: left out rather than refused. */
const isBlank = (m: MilestoneForm) => [m.title, m.description, m.dueOn].every((t) => !t.trim());

/** The milestones the teacher has written, leaving out any blank row. */
export const writtenMilestones = (p: ProjectPart): MilestoneForm[] => p.milestones.filter((m) => !isBlank(m));
const objectives = (p: ProjectPart) => p.objectives.map((o) => o.trim()).filter(Boolean);

/** What is wrong with the brief whether or not it is published: the kind, the numbers and each milestone. */
export function briefProblems(p: ProjectPart): string[] {
  const out: string[] = [];
  if (p.type === null) out.push('Choose the kind of project.');
  const size = wholeNumber(p.groupSize, GROUP.min, GROUP.max);
  if (p.grouping === 'group' && (size === null || Number.isNaN(size))) out.push(`A group has ${GROUP.min} to ${GROUP.max} learners.`);
  if (Number.isNaN(wholeNumber(p.weeks, WEEKS.min, WEEKS.max))) out.push(`The duration is a whole number of weeks from ${WEEKS.min} to ${WEEKS.max}.`);
  p.milestones.forEach((m, i) => {
    if (isBlank(m)) return;
    if (!m.title.trim()) out.push(`Milestone ${i + 1} needs a title.`);
    if (m.dueOn.trim() && !isDay(m.dueOn.trim())) out.push(`Milestone ${i + 1}’s date is written as YYYY-MM-DD, like 2027-02-01.`);
  });
  return out;
}

/** What a published project still lacks from its brief, each in its place in the form's order. */
export function missingFromBrief(p: ProjectPart): { objectives: string | null; weeks: string | null; milestones: string | null } {
  return {
    objectives: objectives(p).length === 0 ? 'Add at least one project objective.' : null,
    weeks: p.weeks.trim() === '' ? 'Give the project’s duration in weeks.' : null,
    milestones: writtenMilestones(p).length === 0 ? 'Add at least one milestone.' : null,
  };
}

/** What the API reads. Call it once briefProblems is empty. */
export function toProjectInput(p: ProjectPart): BriefInput {
  return {
    driving_question: p.drivingQuestion.trim(),
    type: p.type ?? 'research',
    grouping: p.grouping,
    group_size: p.grouping === 'group' ? wholeNumber(p.groupSize, GROUP.min, GROUP.max) : null,
    objectives: objectives(p),
    weeks: wholeNumber(p.weeks, WEEKS.min, WEEKS.max),
    safety: p.safety.trim(),
    reflection_prompt: p.reflectionPrompt.trim(),
    defence_question: p.defenceQuestion.trim(),
    first_question: p.grouping === 'group' ? p.firstQuestion : '',
    proposal_required: p.proposalRequired,
    milestones: writtenMilestones(p).map((m) => ({
      title: m.title.trim(),
      description: m.description.trim(),
      evidence_kind: m.evidence,
      due_on: m.dueOn.trim() || null,
    })),
  };
}

/** A saved brief back in the form. */
export function projectFromBrief(b: Brief): ProjectPart {
  return {
    drivingQuestion: b.driving_question,
    type: b.type,
    grouping: b.grouping,
    groupSize: b.group_size === null ? '' : String(b.group_size),
    objectives: b.objectives.length > 0 ? [...b.objectives] : [''],
    weeks: b.weeks === null ? '' : String(b.weeks),
    safety: b.safety,
    reflectionPrompt: b.reflection_prompt,
    defenceQuestion: b.defence_question,
    firstQuestion: b.first_question,
    proposalRequired: b.proposal_required,
    milestones:
      b.milestones.length > 0
        ? b.milestones.map((m) => ({ title: m.title, description: m.description, evidence: m.evidence_kind, dueOn: m.due_on ?? '' }))
        : [emptyMilestone()],
  };
}
