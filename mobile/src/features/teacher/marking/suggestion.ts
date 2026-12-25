/**
 * A marking suggestion as the pages read it. It is for the teacher alone: it is asked for when they open work that
 * waits to be marked, it marks nothing, and where none comes the page marks as it always has.
 */
import type { components } from '@/lib/api/schema';

export type ApiSuggestion = components['schemas']['MarkingSuggestion'];
export type SuggestionUse = components['schemas']['MarkingSuggestionUse'];
type Observation = components['schemas']['MarkingObservation'];

/** How often work is read again while a suggestion for it is being made. */
export const SUGGESTION_WAIT_MS = 3000;

/** Reads again only while the answer is still to come. */
export const rereadEvery = (suggestions: readonly (ApiSuggestion | null | undefined)[]): number | false => (suggestions.some((s) => s?.status === 'pending') ? SUGGESTION_WAIT_MS : false);

/** What marking sends of the suggestion the teacher had before them; null where there was none to use. */
export function suggestionUse(suggestion: ApiSuggestion | null | undefined, rejected = false): SuggestionUse | null {
  return suggestion?.status === 'ready' ? { id: suggestion.id, rejected } : null;
}

const STEPS: Readonly<Record<string, string>> = { understand: 'Understanding', plan: 'Plan', solve: 'Working', reflect: 'Reflection', part2: 'Part 2' };

/** A place in the work in the page's words, "Task 2, line 3"; '' for one it has no words for. */
export function placeLabel(place: string): string {
  const line = /^(?:solve\.(\d+)|response):(\d+)$/.exec(place);
  if (line) return `${line[1] === undefined ? 'Answer' : `Task ${Number(line[1]) + 1}`}, line ${Number(line[2]) + 1}`;
  return STEPS[place] ?? '';
}

/** What was seen, with where in the work it was seen, so the teacher can look for themselves. */
export function seenAt({ text, place }: Observation): string {
  const where = placeLabel(place);
  return where ? `${text} (${where})` : text;
}
