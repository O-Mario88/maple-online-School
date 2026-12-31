/** What a teacher has given a past paper's written answers, and what is left (acceptance audit PP09). */
import { firstAnswer, isWhole, moved, nextAnswer, openingAwards, type PaperAnswer, type PaperSheet, sendState, sharesSay, toMarkSays } from './paper-marks';

const answer = (n: number, over: Partial<PaperAnswer> = {}): PaperAnswer => ({
  n, question: `Question ${n}?`, figure_url: null, figure_label: '', answer: 'Cost = 48,000', out_of: 3, awards: null,
  guide: [{ says: 'Finds the cost', marks: 1 }, { says: 'Finds 25%', marks: 2 }], ...over,
});
const sheet = (over: Partial<PaperSheet> = {}): PaperSheet => ({
  name: 'UCE Mathematics 2025, Paper 1', maple_marks: 52, teacher_marks: 19, left_marks: 12, total_marks: 100, to_mark: 2,
  answers: [answer(11), answer(12, { awards: [1, 2] }), answer(14, { answer: ' ' }), answer(15)], sent_score: null, changed: false, version: 0, feedback: '', ...over,
});

it('gives a line nothing until the teacher does, and never more than it carries', () => {
  const a = answer(11);
  const none = openingAwards(a);
  expect(none).toEqual([null, null]);
  expect(isWhole(none)).toBe(false);
  expect(moved(none, a, 0, 1)).toEqual([1, null]);
  expect(moved(moved(none, a, 0, 1), a, 0, 1)).toEqual([1, null]);
  expect(moved(none, a, 1, -1)).toEqual([null, 0]);
  expect(isWhole(moved([1, null], a, 1, 1))).toBe(true);
});

it('goes round the answers still to be marked, passing over those marked or left blank', () => {
  expect(firstAnswer(sheet())).toBe(11);
  expect(nextAnswer(sheet(), 11)).toBe(15);
  expect(nextAnswer(sheet(), 15)).toBe(11);
  expect(nextAnswer(sheet({ answers: [answer(11)] }), 11)).toBeNull();
  expect(firstAnswer(sheet({ answers: [] }))).toBeNull();
});

it('says what is done and what is left', () => {
  expect(toMarkSays(sheet())).toBe('2 answers to mark');
  expect(toMarkSays(sheet({ to_mark: 0 }))).toBe('Every answer marked');
  expect(sharesSay(sheet())).toBe('52 marked by Maple, 19 by you. 12 marks are still to give.');
  expect(sharesSay(sheet({ left_marks: 0 }))).toBe('52 marked by Maple, 19 by you.');
});

it('sends once all is marked, and again only when a mark has changed', () => {
  expect(sendState(sheet())).toBe('wait');
  expect(sendState(sheet({ to_mark: 0 }))).toBe('ready');
  expect(sendState(sheet({ to_mark: 0, sent_score: 83 }))).toBe('sent');
  expect(sendState(sheet({ to_mark: 0, sent_score: 83, changed: true }))).toBe('correct');
});
