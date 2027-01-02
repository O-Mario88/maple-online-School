/** What the heatmap's support actions say and who they are for: pure, so every line shown is tested. */
import { CARRY_ON_FROM } from '@/lib/bands';

import type { CompetencyItem, MasteryStudent, MasteryViewModel } from './learners-data';

/** A percentage below this is a weakness in the topic. */
const WEAK_BELOW = CARRY_ON_FROM;

export interface Pack {
  readonly topicId: number;
  readonly topic: string;
  readonly video: string;
  readonly videoMinutes: number;
  readonly exercise: string;
  readonly questions: number;
}

export interface NotSent {
  readonly student_id: number;
  readonly reason: string;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const first = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** The two things a pack holds, as they really are for one learner. */
export function packLines(pack: Pack): { video: string; questions: string } {
  const minutes = pack.videoMinutes > 0 ? ` (${pack.videoMinutes} min)` : '';
  return {
    video: pack.video ? `Remedial video: ${pack.video}${minutes}` : `No video on ${pack.topic} left to send`,
    questions: pack.exercise
      ? `${pack.exercise} (${count(pack.questions, 'question', 'questions')})`
      : `No questions on ${pack.topic} left to send`,
  };
}

/** Whether a pack with these choices would hold anything for the learner. */
export function packHolds(pack: Pack | null, wants: { video: boolean; questions: boolean }): boolean {
  return pack !== null && ((wants.video && pack.video !== '') || (wants.questions && pack.exercise !== ''));
}

/** The toast after support is given: who it reached, and who it didn't and why. */
export function reachedWords(done: string, notSent: readonly NotSent[], students: readonly { id: number; name: string }[]): string {
  const missed = notSent.map((m) => `${students.find((s) => s.id === m.student_id)?.name ?? 'One learner'}: ${m.reason}`);
  return [done, ...missed].join(' ');
}

/** A first draft of a message home. One learner's figures never go to another's parents, so a shared one names nobody. */
export function parentDraft(students: readonly MasteryStudent[], fallback: string): string {
  if (students.length !== 1) return 'Quick progress note from class: this week we are practising the topics that need more work. Please ask your child to show you what they are working on.';
  const [st] = students;
  const focus = st.weakestCompetency || fallback || 'recent classwork';
  const standing = st.overall === null ? '' : ` currently at ${st.overall}% overall.`;
  return `Quick progress note for ${st.name}'s guardian:${standing} Focusing this week on ${focus} with targeted practice.`;
}

/** Learners with a gap or a low figure in the topic: who a support group on it is for. */
export function learnersNeeding(vm: MasteryViewModel, topic: CompetencyItem): MasteryStudent[] {
  const at = vm.competencies.findIndex((c) => c.id === topic.id);
  return vm.students.filter((s) => {
    const score = s.scores[at];
    const low = score !== null && score !== undefined && !s.soFar[at] && score < WEAK_BELOW;
    return low || s.gaps.some((g) => g.topicId === topic.id);
  });
}

/** The class's topics by how many learners have a gap in them, most first; topics nobody has a gap in are left out. */
export function commonGaps(vm: MasteryViewModel): { topic: CompetencyItem; learners: number }[] {
  return vm.competencies
    .map((topic) => ({ topic, learners: vm.students.filter((s) => s.gaps.some((g) => g.topicId === topic.id)).length }))
    .filter((g) => g.learners > 0)
    .sort((a, b) => b.learners - a.learners);
}

/** The class insight on shared gaps, from the class averages or, while too little is marked for one, the gaps named. */
export function commonGapsWords(vm: MasteryViewModel, lowest: readonly CompetencyItem[]): string {
  if (lowest.length > 0) return `${lowest.map((c) => `${c.label} (${c.avg}%)`).join(' and ')} have the lowest class averages.`;
  const shared = commonGaps(vm).slice(0, 2);
  if (shared.length > 0) return `Gaps have shown in ${shared.map((g) => `${g.topic.label} (${count(g.learners, 'learner', 'learners')})`).join(' and ')}.`;
  return vm.activeCohort?.recorded ? 'Mark work in this class to surface class-wide gaps.' : 'Record competency scores to surface class-wide gaps.';
}

export function namesOf(students: readonly { name: string }[]): string {
  return students.length > 4 ? `${students.slice(0, 3).map((s) => first(s.name)).join(', ')} and ${students.length - 3} more` : students.map((s) => s.name).join(', ');
}

/** How a topic stands in the class: who is below 70%, or, before enough is marked to say, who has shown a gap. */
export function topicStanding(vm: MasteryViewModel, topic: CompetencyItem, below: number): string {
  if (below > 0) return `${count(below, 'learner', 'learners')} below 70%`;
  const gaps = commonGaps(vm).find((g) => g.topic.id === topic.id)?.learners ?? 0;
  if (gaps > 0) return `${count(gaps, 'learner has', 'learners have')} shown a gap`;
  return topic.avg === null ? 'Too little marked to say' : 'No learners below 70%';
}
