/**
 * The steps to apply to a saved program, before the learner puts any of them in My Plan: what each says, and the day it
 * starts out with. Maple never picks a day once the program's own deadline has passed; the learner does.
 */
import type { CareerAction, StepSource } from './saved';

const DAY_MS = 86_400_000;
/** How long before the deadline each step is best done by. */
const CHECK_DAYS = 28;
const PREPARE_DAYS = 14;

export interface StepDraft {
  key: 'check' | 'prepare' | 'apply';
  label: string;
  /** What My Plan says, with the program's name. */
  text: string;
  /** YYYY-MM-DD, or "" while the learner has to choose. */
  due: string;
  /** Already in My Plan, so it isn't offered again. */
  planned: boolean;
}

const daysBefore = (iso: string, days: number) => new Date(Date.parse(`${iso}T12:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10);

export function applicationSteps(program: { id: string; title: string; deadline: string }, actions: readonly CareerAction[], today: string): StepDraft[] {
  const passed = program.deadline < today;
  const by = (days: number) => {
    if (passed) return '';
    const day = daysBefore(program.deadline, days);
    return day < today ? today : day;
  };
  const planned = (text: string) => actions.some((a) => a.text === text && a.source?.kind === 'program' && a.source.id === program.id);
  const step = (key: StepDraft['key'], label: string, words: string, days: number): StepDraft => {
    const text = `${words}: ${program.title}`;
    return { key, label, text, due: by(days), planned: planned(text) };
  };
  return [
    step('check', 'Check the current entry requirements', 'Check entry requirements', CHECK_DAYS),
    step('prepare', 'Prepare your results slip, ID and a recommendation', 'Prepare your results slip, ID and a recommendation', PREPARE_DAYS),
    step('apply', 'Apply on the institution’s official site', 'Apply', 0),
  ];
}

/** Where Career Compass shows what a step is for. */
const SECTION: Readonly<Record<StepSource['kind'], string>> = { career: 'explorer', program: 'applications', scholarship: 'scholarships', event: 'events' };
export const sourceHref = (s: StepSource): string => `/learn/careers?tab=${SECTION[s.kind]}`;
