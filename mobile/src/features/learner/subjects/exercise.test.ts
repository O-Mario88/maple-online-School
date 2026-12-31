import { answerOf, exerciseBadge, exerciseLine, expectedAnswer, followUps, givenAnswer, missingLine, parseExercise, toAnswers, type ExerciseSummary, type LearnerExerciseQuestion } from './exercise';

const question = (over: Partial<LearnerExerciseQuestion>): LearnerExerciseQuestion => ({
  id: 1, type: 'multiple_choice', style: 'foundation', prompt: '?', stimulus: '', options: [], lefts: [], rights: [], unit: '', marks: 1, ...over,
});

const choice = question({ id: 1, options: ['1/2', '2/3'], answer: 1 });
const short = question({ id: 2, type: 'short_answer', accepted: ['1/2', 'one half'] });
const calc = question({ id: 3, type: 'calculation', unit: 'litres', number: 450, tolerance: 0.5 });
const matching = question({ id: 4, type: 'matching', lefts: ['1/4', '1/2'], rights: ['0.25', '0.5'], pairs: [{ left: '1/4', right: '0.25' }, { left: '1/2', right: '0.5' }] });
const written = question({ id: 5, type: 'written_explanation', model_answer: '10/15 > 9/15' });

describe('answering an exercise', () => {
  it('reads a number whose thousands are set apart', () => {
    const read = (number: string) => answerOf(calc, { number });
    expect([read('8,000'), read('1 250 000.5'), read('8000'), read('-1,200')]).toEqual([{ number: 8000 }, { number: 1250000.5 }, { number: 8000 }, { number: -1200 }]);
    expect([read('8,00'), read('1,2,3'), read('eight')]).toEqual([null, null, null]);
  });

  it('turns what the learner gave into the API’s answers, and names what is still unanswered', () => {
    expect(answerOf(choice, { choice: 0 })).toEqual({ choice: 0 });
    expect(answerOf(short, { text: '  ' })).toBeNull();
    expect(answerOf(calc, { number: ' 450.5 ' })).toEqual({ number: 450.5 });
    expect(answerOf(calc, { number: 'many' })).toBeNull();
    expect(answerOf(matching, { matches: ['0.25', null] })).toBeNull();
    expect(answerOf(matching, { matches: ['0.25', '0.5'] })).toEqual({ matches: ['0.25', '0.5'] });
    expect(answerOf(written, { text: 'Because' })).toEqual({ text: 'Because' });

    const { answers, missing } = toAnswers([choice, short, calc, written], { 1: { choice: 1 }, 5: { text: 'x' } });
    expect(answers).toEqual({ 1: { choice: 1 }, 5: { text: 'x' } });
    expect(missing).toEqual([2, 3]);
    expect(missingLine([2])).toBe('Answer question 2 before you check your work.');
    expect(missingLine([2, 3, 5])).toBe('Answer questions 2, 3 and 5 before you check your work.');
  });

  it('says what was expected and what the learner gave, in words', () => {
    expect(expectedAnswer(choice)).toBe('2/3');
    expect(expectedAnswer(short)).toBe('1/2 or one half');
    expect(expectedAnswer(calc)).toBe('450 litres (within 0.5)');
    expect(expectedAnswer(matching)).toBe('1/4 → 0.25; 1/2 → 0.5');
    expect(expectedAnswer(written)).toBe('10/15 > 9/15');
    expect(givenAnswer(choice, { choice: 0 })).toBe('1/2');
    expect(givenAnswer(calc, { number: 400 })).toBe('400 litres');
    expect(givenAnswer(matching, { matches: ['0.5', '0.25'] })).toBe('1/4 → 0.5; 1/2 → 0.25');
    expect(givenAnswer(written, undefined)).toBe('');
  });
});

describe('an exercise in its subject', () => {
  const ex = (over: Partial<ExerciseSummary> = {}): ExerciseSummary => ({
    id: 7, title: 'Fractions', topic: 3, topic_name: 'Fractions', outcome: 'Compares fractions', difficulty: 'foundation', status: 'published', questions: 1, attempts: 0, best: null, lesson: null, ...over,
  });

  it('describes it and badges the learner’s best', () => {
    expect(exerciseLine(ex())).toBe('Fractions · Foundation · 1 question');
    expect(exerciseBadge(ex())).toBeNull();
    expect(exerciseBadge(ex({ attempts: 2, best: 85 }))).toEqual({ label: 'Best 85%', tone: 'good' });
    expect(exerciseBadge(ex({ attempts: 1, best: 60 }))).toEqual({ label: 'Best 60%', tone: 'info' });
    expect(exerciseBadge(ex({ attempts: 1, best: 20 }))).toEqual({ label: 'Best 20%', tone: 'warning' });
  });

  it('opens only one of the subject’s exercises from the address', () => {
    expect(parseExercise('7', [ex()])).toBe(7);
    expect(parseExercise('8', [ex()])).toBeNull();
    expect(parseExercise(['7'], [ex()])).toBeNull();
  });

  it('suggests the topic’s resources that cover the outcome', () => {
    const resources = [{ id: 'a', outcomes: [1, 2] }, { id: 'b', outcomes: [3] }, { id: 'c', outcomes: [2] }];
    expect(followUps(resources, 2).map((r) => r.id)).toEqual(['a', 'c']);
    expect(followUps(resources, null)).toEqual([]);
  });
});
