/**
 * What a syllabus leaves to the school on a topic (migration 00076, docs/curriculum-ncdc.md NR10): a topic that is
 * one of a group the school teaches some of, such as two of Physical Education S3's six games, or a topic whose
 * subtopics the school picks one of, such as Agriculture S2's poultry, fish, rabbits or goats. The learner topic
 * page, the coverage matrix and the scheme of work word it the same way. Which a school picked is not recorded yet.
 */
import type { components } from '@/lib/api/schema';

export type TopicChoice = NonNullable<components['schemas']['TopicChoice']>;

export const SCHOOL_CHOICE_LABEL = 'School’s choice';

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

function count(n: number): string {
  return WORDS[n] ?? String(n);
}

function listOf(names: readonly string[]): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * "Term 1 games: each school chooses two of these three, Basketball, Rugby and Hockey." or "Each school chooses one
 * of these subtopics, Poultry and Rabbits."
 */
export function choiceLine(c: TopicChoice): string {
  if (c.kind === 'subtopic') return `Each school chooses ${count(c.pick)} of these subtopics, ${listOf(c.options)}.`;
  return `${c.name}: each school chooses ${count(c.pick)} of these ${count(c.options.length)}, ${listOf(c.options)}.`;
}
