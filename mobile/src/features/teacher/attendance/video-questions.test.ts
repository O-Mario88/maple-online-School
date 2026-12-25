import { type LessonVideoPrompt, bringOver, draftsFrom, inputFrom, newDraft, problemWith, secondsOf } from './video-questions';

const kept = (over: Partial<LessonVideoPrompt> = {}): LessonVideoPrompt => ({
  id: 4, at: 100, kind: 'predict', prompt: 'What comes next?', note: 'We square it.', caption: '', moved: false, left: 0, replies: [], ...over,
});

describe('a moment in the video', () => {
  test('is written as minutes and seconds, or with hours', () => {
    expect([secondsOf('1:40'), secondsOf(' 0:05 '), secondsOf('12:00'), secondsOf('1:02:03')]).toEqual([100, 5, 720, 3723]);
  });
  test('anything else is not a moment', () => {
    expect(['', '90', '1:75', '1:60:00', 'a:bc', '-1:00', '1:4'].map(secondsOf)).toEqual(Array(7).fill(null));
  });
});

describe('the questions as the teacher edits them', () => {
  test('one learners have answered is held, since their answers are to its words', () => {
    const reply = { learner: 1, name: 'Amina', reply: '25', replied_at: '2026-12-25T08:00:00Z' };
    const [open, held] = draftsFrom([kept(), kept({ id: 5, at: 200, replies: [reply] })]);
    expect([open.moment, open.held, held.held, held.replies]).toEqual(['1:40', false, true, [reply]]);
  });
  test("an earlier recording's are placed again as new ones", () => {
    const [draft] = bringOver([kept({ replies: [{ learner: 1, name: 'Amina', reply: '25', replied_at: '' }] })]);
    expect([draft.id, draft.moment, draft.prompt, draft.held, draft.replies]).toEqual([undefined, '1:40', 'What comes next?', false, []]);
  });
  test('are sent whole, with moments in seconds', () => {
    expect(inputFrom(9, [...draftsFrom([kept()]), { ...newDraft(), moment: '3:00', kind: 'compare', prompt: ' Yours? ', note: ' Mine. ' }])).toEqual({
      recording: 9,
      prompts: [
        { id: 4, at: 100, kind: 'predict', prompt: 'What comes next?', note: 'We square it.' },
        { at: 180, kind: 'compare', prompt: 'Yours?', note: 'Mine.' },
      ],
    });
  });
});

describe('what stops them being saved', () => {
  const draft = (over: object) => ({ ...newDraft(), moment: '1:00', prompt: 'Think', ...over });
  test('nothing, when each is complete', () => {
    expect(problemWith([draft({}), draft({ moment: '2:00' })], 600)).toBeNull();
    expect(problemWith([], 600)).toBeNull();
  });
  test.each([
    ['Write each question.', [draft({ prompt: '  ' })]],
    ['Write each moment as minutes and seconds, such as 4:30.', [draft({ moment: '430' })]],
    ['This video is 10:00 long. Put each question inside it.', [draft({ moment: '10:01' })]],
    ['Two questions are at the same moment.', [draft({}), draft({})]],
    ['Write your own answer for learners to compare theirs with.', [draft({ kind: 'compare' })]],
  ])('%s', (message, drafts) => {
    expect(problemWith(drafts, 600)).toBe(message);
  });
});
