import { emptyExerciseForm, emptyQuestion, type ExercisePlaces, lessonChoices, placedLesson, placesLine, topicChoice, exerciseFromSaved, exerciseProblems, exerciseUsage, isAutoMarked, questionBalance, retyped, toExerciseInput, untied, type ExerciseForm, type ExerciseRow, type StaffExercise } from './exercise-form';

const fractions = (over: Partial<ExerciseForm> = {}): ExerciseForm => ({
  ...emptyExerciseForm(),
  title: ' Comparing fractions ',
  classLevel: 6,
  subject: 1,
  topic: 61,
  outcome: 41,
  questions: [
    { ...emptyQuestion('multiple_choice'), prompt: 'Which is largest?', options: ['1/2', ' 2/3 ', ''], answer: 1 },
    { ...emptyQuestion('calculation'), prompt: '3/4 of 600 litres?', number: '450', tolerance: '', unit: ' litres ', marks: '2' },
    { ...emptyQuestion('matching'), prompt: 'Match them', pairs: [{ left: '1/4', right: '0.25' }, { left: '1/2', right: '0.5' }] },
    { ...emptyQuestion('written_explanation'), prompt: 'Why?', modelAnswer: 'Because 10/15 > 9/15.' },
  ],
  ...over,
});

describe('an exercise in Create Assignment', () => {
  it('starts with one multiple choice question at the standard difficulty', () => {
    const f = emptyExerciseForm();
    expect(f.difficulty).toBe('standard');
    expect(f.questions).toEqual([emptyQuestion('multiple_choice')]);
    expect(emptyQuestion('multiple_choice').options).toEqual(['', '']);
    expect(emptyQuestion('matching').pairs).toHaveLength(2);
    expect(isAutoMarked('calculation')).toBe(true);
    expect(isAutoMarked('problem_solving')).toBe(false);
  });

  it('sends only what each question type uses, with blank options dropped and marks defaulting to one', () => {
    const body = toExerciseInput(fractions(), true, null);
    expect(body).toMatchObject({ title: 'Comparing fractions', class_level_id: 6, subject_id: 1, topic_id: 61, outcome_id: 41, difficulty: 'standard', publish: true, school_id: null });
    expect(body.questions[0]).toMatchObject({ type: 'multiple_choice', options: ['1/2', '2/3'], answer: 1, marks: 1, accepted: [], pairs: [] });
    expect(body.questions[1]).toMatchObject({ number: 450, tolerance: 0, unit: 'litres', marks: 2, options: [] });
    expect(body.questions[3]).toMatchObject({ model_answer: 'Because 10/15 > 9/15.', number: null, answer: null });
  });

  it('names what is missing in the API’s words', () => {
    expect(exerciseProblems(fractions(), true)).toEqual([]);
    expect(exerciseProblems(fractions({ outcome: null, questions: [] }), false)).toEqual([]);
    expect(exerciseProblems(fractions({ outcome: null }), true)).toContain('Choose the learning outcome the exercise practises before you publish it.');
    expect(exerciseProblems(fractions({ topic: null }), false)).toContain('Choose the topic the exercise practises.');
    const broken = fractions({
      questions: [
        { ...emptyQuestion('multiple_choice'), prompt: 'x', options: ['a', 'b'], answer: null },
        { ...emptyQuestion('short_answer'), prompt: 'x', accepted: [' '] },
        { ...emptyQuestion('calculation'), prompt: 'x', number: 'four' },
        { ...emptyQuestion('matching'), prompt: 'x', pairs: [{ left: 'a', right: '1' }, { left: 'b', right: '1' }] },
        { ...emptyQuestion('data_interpretation'), prompt: 'x', modelAnswer: 'It rises.' },
        { ...emptyQuestion('structured'), prompt: 'x', modelAnswer: 'y', marks: '11' },
      ],
    });
    expect(exerciseProblems(broken, false)).toEqual([
      'Question 1: choose which option is right.',
      'Question 2: give between 1 and 10 answers it accepts.',
      'Question 3: give the answer as a number.',
      'Question 4: make each item on the right different.',
      'Question 5: add the data learners interpret.',
      'Question 6: give it between 1 and 10 marks.',
    ]);
  });

  it('reopens a saved exercise as it was written', () => {
    const saved = {
      id: 9, title: 'Fractions', instructions: 'Go', class_level_id: 6, subject_id: 1, topic_id: 61, outcome_id: 41, difficulty: 'advanced',
      questions: [{ id: 3, type: 'calculation', prompt: 'p', stimulus: '', options: [], answer: null, pairs: [], accepted: [], number: 2.5, tolerance: 0.1, unit: 'm', model_answer: '', explanation: 'e', marks: 3 }],
    } as unknown as StaffExercise;
    const f = exerciseFromSaved(saved);
    expect(f).toMatchObject({ title: 'Fractions', instructions: 'Go', classLevel: 6, topic: 61, outcome: 41, difficulty: 'advanced' });
    expect(f.questions[0]).toMatchObject({ type: 'calculation', number: '2.5', tolerance: '0.1', unit: 'm', explanation: 'e', marks: '3' });
  });
});

describe('foundation and applied questions', () => {
  const maize = { ...emptyQuestion('calculation'), style: 'applied' as const, prompt: 'How much maize is kept?', stimulus: ' A farmer sold 3/4 of 100 kg. ', number: '25' };

  it('keeps the outcome a question practises, and drops it with the topic it belonged to', () => {
    const body = toExerciseInput(fractions({ questions: [{ ...emptyQuestion('short_answer'), prompt: 'x', accepted: ['1'], outcomeId: 42 }] }), true, null);
    expect(body.questions[0].outcome_id).toBe(42);
    const saved = { title: 't', instructions: '', class_level_id: 6, subject_id: 1, topic_id: 61, outcome_id: 41, difficulty: 'standard', questions: [{ id: 1, style: 'foundation', ...body.questions[0] }] } as unknown as StaffExercise;
    const form = exerciseFromSaved(saved);
    expect(form.questions[0].outcomeId).toBe(42);
    expect(retyped(form.questions[0], 'structured').outcomeId).toBe(42);
    expect(untied(form.questions)[0].outcomeId).toBeNull();
  });

  it('starts a question as a foundation question and keeps its style when its type changes', () => {
    expect(emptyQuestion('calculation').style).toBe('foundation');
    expect(retyped(maize, 'short_answer').style).toBe('applied');
  });

  it('sends the style with the situation, and an applied question needs its situation', () => {
    const body = toExerciseInput(fractions({ questions: [maize] }), true, null);
    expect(body.questions[0]).toMatchObject({ style: 'applied', stimulus: 'A farmer sold 3/4 of 100 kg.' });
    expect(exerciseProblems(fractions({ questions: [{ ...maize, stimulus: ' ' }] }), true)).toEqual([
      'Question 1: describe the real-life situation an applied question works from.',
    ]);
  });

  it('shows the balance and suggests the missing kind without blocking', () => {
    const foundation = fractions().questions;
    expect(questionBalance(foundation)).toEqual({
      line: '4 foundation · 0 applied',
      advice: 'Add an applied question so learners use the topic in a real-life situation.',
    });
    expect(questionBalance([maize])).toEqual({ line: '0 foundation · 1 applied', advice: 'Add a foundation question so learners practise the skill on its own first.' });
    expect(questionBalance([...foundation, maize])).toEqual({ line: '4 foundation · 1 applied', advice: null });
    expect(questionBalance([])).toBeNull();
  });

  it('reads the style back from a saved exercise', () => {
    const saved = { questions: [{ type: 'calculation', style: 'applied', prompt: 'p', stimulus: 's', options: [], answer: null, pairs: [], accepted: [], number: 25, tolerance: 0, unit: '', model_answer: '', explanation: '', marks: 1 }] } as unknown as StaffExercise;
    expect(exerciseFromSaved(saved).questions[0].style).toBe('applied');
  });
});

describe('an exercise in Marking', () => {
  const row = (over: Partial<ExerciseRow> = {}): ExerciseRow => ({
    id: 1, title: 'Fractions', status: 'published', origin: 'school', difficulty: 'standard', class_name: 'S1', subject_name: 'Mathematics',
    topic_name: 'Fractions', school_name: 'Hill School', updated_at: '2026-12-06T08:00:00Z', questions: 5, attempts: 0, learners: 0, average: null, gaps: 0, ...over,
  });

  it('says nobody has tried it yet', () => {
    expect(exerciseUsage(row())).toBe('5 questions · Not tried yet');
  });

  it('says how many learners tried it, their average and who has a gap', () => {
    expect(exerciseUsage(row({ questions: 1, attempts: 7, learners: 3, average: 64, gaps: 1 }))).toBe('1 question · 3 learners, 7 tries · Average 64% · 1 with a gap');
    expect(exerciseUsage(row({ attempts: 1, learners: 1, average: null }))).toBe('5 questions · 1 learner, 1 try · Written answers still to check');
  });
});

describe('where an exercise goes', () => {
  const at = '2026-12-30T08:00:00Z';
  const places: ExercisePlaces = {
    lessons: [
      { id: 5, title: 'Halves', class_title: 'S3 Blue', school_id: 1, topic_id: 61, at, recorded: true, exercises: 1 },
      { id: 6, title: 'Thirds', class_title: 'S3 Blue', school_id: 1, topic_id: 62, at, recorded: false, exercises: 0 },
      { id: 7, title: 'Elsewhere', class_title: 'S3', school_id: 2, topic_id: null, at, recorded: true, exercises: 0 },
    ],
    topics: [{ id: 61, exercises: 0 }, { id: 62, exercises: 2 }],
  };

  it('says how many lessons and sub-topics have one', () => {
    expect(placesLine(places, null)).toBe('1 of 3 lessons and 1 of 2 sub-topics have an exercise.');
    expect(placesLine(places, 1)).toBe('1 of 2 lessons and 1 of 2 sub-topics have an exercise.');
    expect(placesLine({ ...places, lessons: [] }, null)).toBe('1 of 2 sub-topics have an exercise.');
  });

  it('offers the school’s lessons, naming what each still lacks', () => {
    expect(lessonChoices(places, 1, null).map((o) => o.label)).toEqual(['Halves · S3 Blue', 'Thirds · S3 Blue · no video yet · no exercise yet']);
    expect(lessonChoices(places, 1, { id: 99, title: 'A colleague’s' })[0]).toEqual({ key: '99', label: 'A colleague’s' });
    expect(topicChoice({ id: 61, name: 'Fractions' }, places, 'topic')).toBe('Fractions · no exercise yet');
    expect(topicChoice({ id: 61, name: 'Fractions' }, places, 'lesson')).toBe('Fractions');
  });

  it('takes the lesson’s sub-topic, and keeps the outcome when it is the same one', () => {
    expect(placedLesson(fractions(), places, 6)).toMatchObject({ lesson: 6, topic: 62, outcome: null });
    expect(placedLesson(fractions(), places, 5)).toEqual({ lesson: 5 });
    expect(placedLesson(fractions(), places, 7)).toEqual({ lesson: 7 });
  });

  it('needs the lesson, and sends it only when the exercise follows one', () => {
    expect(exerciseProblems(fractions({ spot: 'lesson' }), true)).toEqual(['Choose the lesson the exercise follows.']);
    expect(toExerciseInput(fractions({ spot: 'lesson', lesson: 5 }), true, null).lesson_id).toBe(5);
    expect(toExerciseInput(fractions({ spot: 'topic', lesson: 5 }), true, null).lesson_id).toBeNull();
  });
});
