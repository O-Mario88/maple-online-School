/**
 * NCDC's Guidelines on Project-Based Learning (2024) in the project builder (docs/curriculum-ncdc.md section 10, N4b):
 * the seven standards a project should meet (pp. 7–9), judged from what the teacher has written so far, and two
 * starting points the teacher edits freely: milestones from the seven stages of the guidelines' eight-week timeline
 * (pp. 12–14) and rubric criteria from the five of their sample rubric (pp. 19–20), worded at Maple's three formative
 * levels. Everything is in Maple's words. The standards advise and never stop a teacher saving or publishing.
 */
import { emptyCriterion, type ActivityForm, type CriterionForm } from './activity-form';
import { emptyMilestone, writtenMilestones, type MilestoneEvidence, type MilestoneForm } from './project-form';

/** Sustained inquiry: teams hand in work at least this many times before their final report. */
const MIN_INQUIRY_MILESTONES = 3;

export type StandardKey =
  | 'driving_question'
  | 'sustained_inquiry'
  | 'authenticity'
  | 'voice_and_choice'
  | 'reflection'
  | 'critique_and_revision'
  | 'public_product';

export interface Standard {
  key: StandardKey;
  name: string;
  met: boolean;
  /** What meets the standard, or what the teacher can do to meet it. */
  advice: string;
}

type Judge = (f: ActivityForm) => boolean;

const STANDARDS: readonly { key: StandardKey; name: string; judge: Judge; met: string; missing: string }[] = [
  {
    key: 'driving_question',
    name: 'Driving question',
    judge: (f) => f.project.drivingQuestion.trim() !== '',
    met: 'An open question frames the work.',
    missing: 'Write the open question the project answers.',
  },
  {
    key: 'sustained_inquiry',
    name: 'Sustained inquiry',
    judge: (f) => writtenMilestones(f.project).length >= MIN_INQUIRY_MILESTONES,
    met: 'Teams inquire over several milestones before their final report.',
    missing: `Give at least ${MIN_INQUIRY_MILESTONES} milestones, so teams inquire over time before their final report.`,
  },
  {
    key: 'authenticity',
    name: 'Authenticity',
    judge: (f) => f.scenario.trim() !== '',
    met: 'The problem comes from a real situation.',
    missing: 'Describe the real problem from learners’ school or community.',
  },
  {
    key: 'voice_and_choice',
    name: 'Voice and choice',
    judge: (f) => f.project.proposalRequired,
    met: 'Teams propose their own approach for you to approve.',
    missing: 'Ask for a proposal, so teams choose how they tackle the question.',
  },
  {
    key: 'reflection',
    name: 'Reflection',
    judge: (f) => f.project.reflectionPrompt.trim() !== '',
    met: 'Each learner reflects on what they learned.',
    missing: 'Ask a reflection question each learner answers.',
  },
  {
    key: 'critique_and_revision',
    name: 'Critique and revision',
    judge: () => true,
    met: 'You review every milestone and may return it for more work.',
    missing: '',
  },
  {
    key: 'public_product',
    name: 'Public product',
    judge: (f) => writtenMilestones(f.project).some((m) => m.evidence === 'presentation_notes'),
    met: 'Teams present their work to others.',
    missing: 'Add a milestone where teams present their work, asking for presentation notes.',
  },
];

/** The seven standards in the guidelines' order, each met or not by the form as it stands. */
export function projectStandards(f: ActivityForm): Standard[] {
  return STANDARDS.map((s) => {
    const met = s.judge(f);
    return { key: s.key, name: s.name, met, advice: met ? s.met : s.missing };
  });
}

/** The seven stages of the eight-week timeline (weeks 3 and 4 are one stage), in Maple's words. */
export const PBL_STAGES: readonly { title: string; description: string; evidence: MilestoneEvidence }[] = [
  { title: 'Launch the question', description: 'Discuss the situation and the driving question; note what you already know and what you need to find out.', evidence: 'research_notes' },
  { title: 'Plan the inquiry', description: 'Agree your focus, objectives and research questions, how you will find answers and what you need.', evidence: 'progress_report' },
  { title: 'Investigate and collect data', description: 'Observe, interview, measure or experiment, and record what you find as you go.', evidence: 'observation_records' },
  { title: 'Analyse and design', description: 'Make sense of your data, sketch possible solutions, and choose one with your reasons.', evidence: 'data_calculations' },
  { title: 'Build and test', description: 'Make a model or draft plan, test whether it works, and record what you change.', evidence: 'design_description' },
  { title: 'Prepare the product', description: 'Finish your report and product, and rehearse presenting them against the rubric.', evidence: 'progress_report' },
  { title: 'Present and reflect', description: 'Present to your class, teachers or community, answer their questions and note what you learned.', evidence: 'presentation_notes' },
];

/** Milestones started from the seven stages, without dates; a fresh copy each time. */
export const stageMilestones = (): MilestoneForm[] => PBL_STAGES.map((s) => ({ ...emptyMilestone(), title: s.title, description: s.description, evidence: s.evidence }));

/** The five criteria of the guidelines' sample rubric, worded at Maple's three formative levels. */
export const PBL_CRITERIA: readonly Pick<CriterionForm, 'name' | 'evidence' | 'furtherPractice' | 'developing' | 'demonstrating'>[] = [
  {
    name: 'Research and information',
    evidence: 'Their notes and the sources they used.',
    furtherPractice: 'Little research, or notes that are hard to use.',
    developing: 'Some research with usable notes; few sources named.',
    demonstrating: 'Thorough research, accurate notes and every source named.',
  },
  {
    name: 'Planning and critical thinking',
    evidence: 'How they made and recorded their decisions.',
    furtherPractice: 'Planning is missing, or decisions are not explained.',
    developing: 'Most decisions are reasoned, with some evidence.',
    demonstrating: 'Decisions are logical, backed by evidence and clearly recorded.',
  },
  {
    name: 'Written plan or report',
    evidence: 'Their written plan or final report.',
    furtherPractice: 'The report is incomplete or hard to follow.',
    developing: 'The report is mostly clear, with some errors.',
    demonstrating: 'The report is complete, clear and correctly written.',
  },
  {
    name: 'The product',
    evidence: 'The design, model or product the project delivers.',
    furtherPractice: 'The product is unfinished.',
    developing: 'The product works but lacks some parts or fresh thinking.',
    demonstrating: 'The product is complete, suits the problem and shows original thinking.',
  },
  {
    name: 'Presentation',
    evidence: 'How they present and answer questions.',
    furtherPractice: 'The presentation is unprepared or unclear.',
    developing: 'The presentation is clear, with some lapses in focus.',
    demonstrating: 'The presentation is well prepared and answers the driving question.',
  },
];

/** Rubric criteria started from the five, assessing no outcome until the teacher links one; a fresh copy each time. */
export const pblCriteria = (): CriterionForm[] => PBL_CRITERIA.map((c) => ({ ...emptyCriterion(), ...c }));
