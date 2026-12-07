/**
 * The end-of-cycle assessment constructs a topic counts towards (phase N5b of docs/curriculum-ncdc.md): those its
 * subject's assessment guidelines link it to, or, while Maple awaits the guidelines, how many the subject has. The
 * learner topic page, the coverage matrix and the scheme of work word them the same way.
 */
import type { components } from '@/lib/api/schema';

export type TopicConstructs = NonNullable<components['schemas']['TopicConstructs']>;

function listOf(items: readonly string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** "Construct 2", "Constructs 1 and 4" or "Constructs awaited": short enough for a badge. */
export function constructsBadge(c: TopicConstructs): string {
  if (c.items.length === 0) return 'Constructs awaited';
  const numbers = listOf(c.items.map((i) => String(i.number)));
  return c.items.length === 1 ? `Construct ${numbers}` : `Constructs ${numbers}`;
}

/** "Construct 2: Plant physiology and adaptation." or "The subject’s 4 constructs await its assessment guidelines." */
export function constructsLine(c: TopicConstructs): string {
  if (c.items.length === 0) {
    return c.awaiting === 1
      ? 'The subject’s 1 construct awaits its assessment guidelines.'
      : `The subject’s ${c.awaiting} constructs await its assessment guidelines.`;
  }
  return c.items.map((i) => `Construct ${i.number}: ${i.name}.`).join(' ');
}
