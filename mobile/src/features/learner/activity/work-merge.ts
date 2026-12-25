/**
 * A learner's work written on two devices, or on one that lost its connection, put back together. Each box keeps what
 * was changed since both last agreed (`base`); where both changed the same words, both stay in the box for the
 * learner to choose from. Nothing written is dropped, and nothing of the other device's is replaced unseen.
 */
import { type Answer, STEP_KEYS, type WorkDraft } from './activity-page';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Something picked rather than written: this device's when it was changed here, else the other's. */
const pick = <T>(base: T, mine: T, theirs: T): T => (same(mine, base) ? theirs : mine);

function words(base = '', mine = '', theirs = ''): string {
  const [was, own, other] = [base.trim(), mine.trim(), theirs.trim()];
  if (own === other || other === was) return mine;
  if (own === was || other.includes(own)) return theirs;
  if (own.includes(other)) return mine;
  return `${theirs}\n\n${mine}`;
}

const listOfWords = (base: readonly string[], mine: readonly string[], theirs: readonly string[]): string[] =>
  Array.from({ length: Math.max(mine.length, theirs.length) }, (_, i) => words(base[i], mine[i], theirs[i]));

type Named<T> = Readonly<Record<string, T | undefined>>;

function named(base: Named<string>, mine: Named<string>, theirs: Named<string>, merge: (b?: string, m?: string, t?: string) => string): Record<string, string> {
  return Object.fromEntries([...new Set([...Object.keys(theirs), ...Object.keys(mine)])].map((k) => [k, merge(base[k], mine[k], theirs[k])]));
}

export function mergeDraft(base: WorkDraft, mine: WorkDraft, theirs: WorkDraft): WorkDraft {
  const further = STEP_KEYS.indexOf(mine.step) >= STEP_KEYS.indexOf(theirs.step) ? mine.step : theirs.step;
  return {
    step: further,
    understand: {
      task: words(base.understand.task, mine.understand.task, theirs.understand.task),
      information: words(base.understand.information, mine.understand.information, theirs.understand.information),
    },
    plan: {
      strategies: pick(base.plan.strategies, mine.plan.strategies, theirs.plan.strategies),
      why: words(base.plan.why, mine.plan.why, theirs.plan.why),
      steps: listOfWords(base.plan.steps, mine.plan.steps, theirs.plan.steps),
      prediction: words(base.plan.prediction, mine.plan.prediction, theirs.plan.prediction),
    },
    solve: {
      answers: listOfWords(base.solve.answers, mine.solve.answers, theirs.solve.answers),
      changes: pick(base.solve.changes, mine.solve.changes, theirs.solve.changes),
      checks: pick(base.solve.checks, mine.solve.checks, theirs.solve.checks),
    },
    reflect: named(base.reflect, mine.reflect, theirs.reflect, words),
  };
}

/** A figure is one value, so it is picked, not joined. */
const figure = (base = '', mine = '', theirs = '') => pick(base, mine, theirs);

export function mergeAnswers(base: readonly Answer[], mine: readonly Answer[], theirs: readonly Answer[]): Answer[] {
  return Array.from({ length: Math.max(mine.length, theirs.length) }, (_, i) => {
    const [b, m, t] = [base[i] ?? {}, mine[i] ?? {}, theirs[i] ?? {}];
    return {
      ...(m.text !== undefined || t.text !== undefined ? { text: words(b.text, m.text, t.text) } : {}),
      ...(m.choice !== undefined || t.choice !== undefined ? { choice: figure(b.choice, m.choice, t.choice) } : {}),
      ...(m.figures || t.figures ? { figures: named(b.figures ?? {}, m.figures ?? {}, t.figures ?? {}, figure) } : {}),
    };
  });
}
