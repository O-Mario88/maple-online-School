import type { MasteryStudent, MasteryViewModel } from './learners-data';
import { commonGapsWords, learnersNeeding, packHolds, packLines, parentDraft, reachedWords, topicStanding } from './support-words';

const student = (id: number, name: string, over: Partial<MasteryStudent> = {}): MasteryStudent => ({
  id, name, email: '', avatar: null, scores: [null, null], soFar: [false, false], overall: null, status: 'no_data',
  weakestCompetency: '', gaps: [], pack: null, ...over,
});
const topic = (id: number, label: string) => ({ id, slug: '', label, avg: null, avgTone: 'muted' as const });
const gap = (topicId: number) => ({ topicId, topic: '', summary: '', outcomes: [] });
const vm = {
  competencies: [topic(1, 'Sets'), topic(2, 'Algebra')],
  students: [student(1, 'Amy K', { gaps: [gap(2)] }), student(2, 'Ben O', { gaps: [gap(2), gap(1)] }), student(3, 'Cat P', { scores: [null, 40] })],
  activeCohort: { recorded: true },
} as unknown as MasteryViewModel;

test('a pack is described by what Maple really holds', () => {
  const pack = { topicId: 2, topic: 'Algebra', video: '', videoMinutes: 0, exercise: 'Equations from words', questions: 3 };
  expect(packLines(pack)).toEqual({ video: 'No video on Algebra left to send', questions: 'Equations from words (3 questions)' });
  expect(packHolds(pack, { video: true, questions: false })).toBe(false);
  expect(packHolds(pack, { video: false, questions: true })).toBe(true);
  expect(packHolds(null, { video: true, questions: true })).toBe(false);
});

test('a message home gives no figure where there is none, and names nobody when it goes to several families', () => {
  expect(parentDraft([student(1, 'Amy K', { weakestCompetency: 'Algebra' })], '')).not.toContain('%');
  expect(parentDraft([student(1, 'Amy K', { overall: 62 })], 'Sets')).toContain('currently at 62% overall');
  const shared = parentDraft([student(1, 'Amy K', { overall: 62 }), student(2, 'Ben O')], '');
  expect(shared).not.toContain('Amy');
  expect(shared).not.toContain('62');
});

test('a group on a topic is for the learners who need it', () => {
  expect(learnersNeeding(vm, vm.competencies[1]).map((s) => s.name)).toEqual(['Amy K', 'Ben O', 'Cat P']);
  expect(learnersNeeding(vm, vm.competencies[0]).map((s) => s.name)).toEqual(['Ben O']);
});

test('shared gaps are named while there is no class average yet', () => {
  expect(commonGapsWords(vm, [])).toBe('Gaps have shown in Algebra (2 learners) and Sets (1 learner).');
});

test('the teacher reads who was not reached and why', () => {
  expect(reachedWords('Sent.', [{ student_id: 2, reason: 'No parent is linked.' }], vm.students)).toBe('Sent. Ben O: No parent is linked.');
});

test('a topic with too little marked is not called fine', () => {
  expect(topicStanding(vm, vm.competencies[1], 0)).toBe('2 learners have shown a gap');
  expect(topicStanding({ ...vm, students: [] }, vm.competencies[1], 0)).toBe('Too little marked to say');
  expect(topicStanding(vm, { ...vm.competencies[0], avg: 80 }, 0)).toBe('1 learner has shown a gap');
  expect(topicStanding(vm, vm.competencies[1], 1)).toBe('1 learner below 70%');
});
