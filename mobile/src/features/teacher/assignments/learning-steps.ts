/** The learning steps a teacher can ask for in an assignment, by the rules of an activity's guidance (the API checks them). */
import type { components } from '@/lib/api/schema';

export type Guidance = NonNullable<NonNullable<components['schemas']['NewAssessment']['builder_config']>['guidance']>;
export type StepSupport = Extract<Guidance['mode'], 'guided' | 'light' | 'independent' | 'exam'>;
export type PromptKey = 'understand' | 'plan' | 'reflect';

export interface StepsChoice {
  /** null asks for no steps, as for a short quiz. */
  readonly support: StepSupport | null;
  readonly prompts: Readonly<Partial<Record<PromptKey, string>>>;
}

export const NO_STEPS: StepsChoice = { support: null, prompts: {} };
export const MAX_PROMPT = 300;

export const SUPPORTS: readonly { readonly key: StepSupport | null; readonly label: string; readonly says: string }[] = [
  { key: null, label: 'No steps', says: 'Learners go straight to their solution. Best for short questions.' },
  { key: 'guided', label: 'Guided', says: 'Learners say what the work asks and plan it first, with your prompts showing. Best for new learning.' },
  { key: 'light', label: 'Light prompts', says: 'The same steps, with your prompts folded until a learner opens them.' },
  { key: 'independent', label: 'Independent', says: 'Learners plan on their own, with no prompts. Best for checking what they can do alone.' },
  { key: 'exam', label: 'Exam conditions', says: 'No steps while they work. Learners look back once you have marked it.' },
];

export const PROMPTS: readonly { readonly key: PromptKey; readonly label: string; readonly hint: string }[] = [
  { key: 'understand', label: 'Prompt for Understand', hint: 'e.g. What is fixed, and what can change?' },
  { key: 'plan', label: 'Prompt for Plan', hint: 'e.g. What will you find first?' },
  { key: 'reflect', label: 'Prompt for Reflect', hint: 'e.g. How did you check your answer?' },
];

/** The steps saved work asks for, as the form shows them. Structured support, which the form doesn't offer, opens as Guided. */
export function stepsOf(guidance: Guidance | undefined): StepsChoice {
  if (!guidance) return NO_STEPS;
  return { support: guidance.mode === 'structured' ? 'guided' : guidance.mode, prompts: guidance.prompts ?? {} };
}

export const hasPrompts = (support: StepSupport | null): boolean => support === 'guided' || support === 'light';

/** What is sent with the assignment; undefined when it asks for no steps. Prompts go only with support that shows them. */
export function guidanceOf({ support, prompts }: StepsChoice): Guidance | undefined {
  if (support === null) return undefined;
  const written = Object.entries(prompts).flatMap(([key, text]) => (text.trim() ? [[key, text.trim()]] : []));
  return { mode: support, ...(hasPrompts(support) && written.length > 0 ? { prompts: Object.fromEntries(written) } : {}) };
}
