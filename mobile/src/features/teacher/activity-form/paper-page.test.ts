/** A past paper on the activity form (acceptance audit PP08): what is asked, what is wrong, and what is sent. */
import { emptyDraft } from './form-page';
import { CHOICES } from './form-live.fixtures';
import { choiceOf, emptyPaper, movedPaper, openProblem, openWords, paperBody, paperChecks, paperChoices, paperProblems, paperSetSays, type StoredPaper, waysToTake } from './paper-page';

// Friday 1 January 2027, 10:00 in Kampala.
const NOW = new Date('2027-01-01T07:00:00Z');
const [PAPER] = CHOICES.papers;
const USUAL = emptyPaper(NOW);
const CHOSEN = { ...USUAL, paper: '61' };
const part = (choice = CHOSEN) => ({ choice, papers: CHOICES.papers });
const DRAFT = { ...emptyDraft(), type: 'past_paper', title: 'Mock', classId: '5:Senior 1 East', subject: '3' };

it('opens the next morning until one, as the drawing writes it', () => {
  expect(openWords(USUAL.opens, USUAL.closes)).toBe('Sat, 2 Jan, 9:00 AM to 1:00 PM');
  expect(openWords(USUAL.opens, { day: '2027-01-03', time: '13:00' })).toBe('Sat, 2 Jan, 9:00 AM to Sun, 3 Jan, 1:00 PM');
});

it('names a paper with what it is, and its length', () => {
  expect(paperChoices(CHOICES.papers)[0].label).toBe('UCE Mathematics 2025, Paper 1 · Maple practice');
  expect(waysToTake(PAPER)[0].label).toBe('Timed mock, 2 h 30 min');
  expect(waysToTake(undefined)[0].label).toBe('Timed mock');
});

it('moves the closing day with the opening day', () => {
  expect(movedPaper(USUAL, { opens: { day: '2027-01-09', time: '09:00' } }).closes).toEqual({ day: '2027-01-09', time: '13:00' });
  expect(movedPaper(USUAL, { opens: { day: '2027-01-02', time: '10:00' } }).closes).toEqual(USUAL.closes);
});

it.each([
  [{ closes: USUAL.opens }, 'The paper closes after it opens.'],
  [{ opens: { day: '2026-12-31', time: '06:00' }, closes: { day: '2027-01-01', time: '09:30' } }, 'Choose a closing time that is still to come.'],
  [{ closes: { day: '2027-01-02', time: '11:00' } }, 'The paper takes 2 h 30 min. Keep it open for at least that long.'],
  [{ closes: { day: '2027-01-02', time: '11:00' }, timed: false }, ''],
  [{}, ''],
])('says what is wrong with its times: %j', (patch, says) => {
  expect(openProblem(part({ ...CHOSEN, ...patch }), NOW)).toBe(says);
});

it('asks for the title, the class and the paper before it is set', () => {
  expect(paperProblems(emptyDraft(), part(USUAL), NOW).map((p) => p.says)).toEqual(['Give the paper a title.', 'Choose the class and subject.', 'Choose the past paper.']);
  expect(paperProblems(DRAFT, part(), NOW)).toEqual([]);
  expect(paperChecks(DRAFT, part(), NOW).map((c) => c.state)).toEqual(['done', 'done', 'done', 'done', 'done']);
  expect(paperChecks(DRAFT, part(), NOW)[4].says).toBe('Maple marks the multiple choice. You mark 5 written answers for each learner.');
});

it('sends the paper with its times, and a draft that has gone by without its closing time', () => {
  const to = { class_ids: [], school_class_ids: [49] };
  expect(paperBody(' Mock ', CHOSEN, to, true, NOW)).toEqual({
    title: 'Mock', instructions: '', type: 'test', is_published: true, due_at: '2027-01-02T10:00:00.000Z',
    paper: { id: 61, timed: true, opens_at: '2027-01-02T06:00:00.000Z' },
    builder_config: { format: 'past_paper', class_ids: [], school_class_ids: [49] },
  });
  const later = new Date('2027-01-05T07:00:00Z');
  expect(paperBody('Mock', CHOSEN, to, false, later)).not.toHaveProperty('due_at');
});

it('reads a stored paper back as it was chosen', () => {
  const stored = { paper: { id: 61, timed: false, opens_at: '2027-01-02T06:00:00Z' }, due_at: '2027-01-02T10:00:00Z' } as StoredPaper;
  expect(choiceOf(stored, NOW)).toEqual({ ...CHOSEN, timed: false });
});

it('says when learners can start it', () => {
  expect(paperSetSays(CHOSEN, NOW)).toBe('Published. Learners can start it on Sat, 2 Jan at 9:00 AM.');
  expect(paperSetSays(CHOSEN, new Date('2027-01-02T07:00:00Z'))).toBe('Published. Learners can start it now.');
});
