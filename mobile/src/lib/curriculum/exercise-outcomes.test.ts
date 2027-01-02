import { answerLine, choiceOf, confirmedLine, outcomeDraft, outcomeOf, outcomesInput, questionChoices, withOwn, type ReviewedExercise } from './exercise-outcomes';

const question: Omit<ReviewedExercise['questions'][number], 'id'> = { type: 'short_answer', style: 'foundation', prompt: 'p', stimulus: '', options: [], answer: null, pairs: [], accepted: [], number: null, tolerance: 0, unit: '', model_answer: '', explanation: '', marks: 1, outcome_id: null };
const exercise = {
  outcome_id: null,
  outcomes_checked_by: '',
  outcomes_checked_at: null,
  questions: [{ ...question, id: 1 }, { ...question, id: 2, outcome_id: 8 }],
} as unknown as ReviewedExercise;
const outcomes = [{ id: 7, description: 'Finds profit' }, { id: 8, description: 'Finds interest' }];

describe('confirming what an exercise teaches', () => {
  it('never guesses: nothing can be sent until a person chooses the outcome', () => {
    expect(outcomesInput(exercise, outcomeDraft(exercise))).toBeNull();
  });

  it('sends every question, null where it teaches what the exercise does', () => {
    const d = withOwn(outcomeDraft(exercise), 7);
    expect(outcomesInput(exercise, d)).toEqual({ outcome_id: 7, questions: [{ id: 1, outcome_id: null }, { id: 2, outcome_id: 8 }] });
    expect(outcomesInput(exercise, withOwn(d, 8))?.questions[1].outcome_id).toBeNull();
  });

  it('offers a question the exercise’s own outcome, then the others', () => {
    expect(questionChoices(outcomes, 7).map((c) => c.label)).toEqual(['The same as the exercise', 'Finds interest']);
    expect(outcomeOf(choiceOf(null))).toBeNull();
    expect(outcomeOf(choiceOf(8))).toBe(8);
  });

  it('gives the right answer in one line, however the question is answered', () => {
    expect(answerLine({ ...question, id: 1, options: ['1/2', '2/3'], answer: 1 })).toBe('2/3');
    expect(answerLine({ ...question, id: 1, number: 450, unit: 'litres' })).toBe('450 litres');
    expect(answerLine({ ...question, id: 1, pairs: [{ left: '1/4', right: '0.25' }] })).toBe('1/4: 0.25');
    expect(answerLine({ ...question, id: 1, accepted: ['1/2', 'half'] })).toBe('1/2 or half');
    expect(answerLine({ ...question, id: 1, model_answer: 'Both over 15.' })).toBe('Both over 15.');
  });

  it('says who confirmed it and when, or that nobody has', () => {
    expect(confirmedLine(exercise)).toBe('Nobody has confirmed these yet.');
    expect(confirmedLine({ ...exercise, outcomes_checked_by: 'Amina Kato', outcomes_checked_at: '2027-01-02T10:00:00Z' })).toMatch(/^Confirmed by Amina Kato on 2 Jan\w* 2027\.$/);
  });
});
