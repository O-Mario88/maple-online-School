import { byLevel, classChoices, dayAfter, dayChoices, doubtWords, learnersBy, markedLine, needSupport, optionLine, partWords, pickedFor, type Question, questionWords, targets, type WorkResult } from './results-data';

const work = {
  key: 'work-1', kind: 'test', title: 'End of topic', subject: 'Mathematics', topics: ['Quadratics'], set_at: '2027-02-10T06:00:00Z', marked_at: '2027-02-12T06:00:00Z', learners: 50,
  summary: { marked: 48, average: 53, highest: 96, lowest: 28, band: 'reteach', support: 19, ready: 5, outcomes: 5, reteach: 2 },
  classes: [{ id: 1, title: 'S3 East Mathematics', level: 'Senior 3', subject: 'Mathematics', learners: 30 }, { id: 2, title: 'S3 West Mathematics', level: 'Senior 3', subject: 'Mathematics', learners: 20 }],
} as unknown as WorkResult;
const ask = (key: string, over: Partial<Question>): Question => ({ key, number: Number(key), name: `Words ${key}`, detail: '', topic: '', outcome: '', topic_id: null, outcome_id: null, tried: 48, percent: 50, band: 'practice', doubt: null, checked: false, ...over });
const result = (over: Partial<WorkResult>): WorkResult => ({ ...work, rubric: false, questions: [], results: [], ...over }) as WorkResult;

test('the work is read for every class it was for, or for one of them', () => {
  expect(classChoices(work)).toEqual([{ key: '', label: 'All its classes' }, { key: '1', label: 'S3 East Mathematics' }, { key: '2', label: 'S3 West Mathematics' }]);
});

test('who is not marked is said, never counted', () => {
  expect(markedLine(work)).toBe('Marked 12 Feb 2027 · 48 of 50 learners marked. The 2 not marked are left out, never counted as zero.');
  expect(markedLine({ ...work, learners: 48 })).toBe('Marked 12 Feb 2027 · 48 of 48 learners marked.');
});

test('questions go by their topic, or by what they ask where all are on one', () => {
  const two = result({ questions: [ask('1', { topic: 'Graphs', outcome: 'Reads roots' }), ask('2', { topic: 'Factors' })] });
  expect(questionWords(two.questions[0], two)).toEqual({ title: 'Graphs', under: 'Reads roots' });
  const one = result({ questions: [ask('1', { topic: 'Graphs' }), ask('2', { topic: 'Graphs' })] });
  expect(questionWords(one.questions[0], one).title).toBe('Words 1');
});

test('a learner with no mark comes last and needs nothing said of them', () => {
  const of = (id: number, name: string, percent: number | null, band: string) => ({ id, name, percent, band, parts: percent === null ? {} : { '1': percent } });
  const d = result({ results: [of(1, 'Amina', null, 'unknown'), of(2, 'Brian', 80, 'ready'), of(3, 'Cate', 20, 'reteach')] as WorkResult['results'] });
  expect(learnersBy(d, '1').map((x) => x.learner.name)).toEqual(['Cate', 'Brian', 'Amina']);
  expect(needSupport(d).map((l) => l.name)).toEqual(['Cate']);
});

test('support begins with the weakest outcome, never with a question that may be at fault', () => {
  const d = result({
    questions: [
      ask('1', { topic: 'Algebra', topic_id: 7, outcome: 'Factorises', outcome_id: 70, percent: 90 }),
      ask('2', { topic: 'Algebra', topic_id: 7, outcome: 'Solves', outcome_id: 71, percent: 38 }),
      ask('3', { topic: 'Graphs', topic_id: 8, percent: 20, doubt: { best: 12, best_missed: 10 } }),
    ],
  });
  const all = [{ id: 7, name: 'Algebra' }, { id: 8, name: 'Graphs' }];
  expect(targets(d, all, 'support').map((t) => t.label)).toEqual(['Solves', 'Factorises', 'Graphs', 'Algebra']);
  expect(targets(d, all, 'challenge')[0].label).toBe('Factorises');
  expect(doubtWords(d.questions[2])).toContain('10 of the 12 learners who did best overall also missed it.');
});

test('a thing to study says what it is, how long, and who has it already', () => {
  const o = { kind: 'exercise', ref: 'exercise:1', content_item: '', title: 'Roots', what: 'Exercise', minutes: 30, questions: 10, on_outcome: true, set_for: 2, suggested: true } as const;
  expect(optionLine(o)).toBe('Exercise · 10 questions · 30 min. On this outcome. Already set for 2 learners.');
  expect(optionLine({ ...o, on_outcome: false, set_for: 0 })).toBe('Exercise · 10 questions · 30 min');
});

test('days to choose from begin the day after, on the school’s calendar', () => {
  expect(dayAfter('2027-02-26', 4)).toBe('2027-03-02');
  expect(dayChoices('2027-02-25')[0].key).toBe('2027-02-26');
});

test('support is for those who missed what it is on, whatever they got overall', () => {
  const d = result({
    questions: [ask('1', { topic_id: 7, outcome_id: 70 }), ask('2', { topic_id: 7, outcome_id: 71 })],
    results: [
      { id: 1, name: 'Amina', percent: 60, band: 'practice', parts: { '1': 90, '2': 30 } },
      { id: 2, name: 'Brian', percent: 45, band: 'reteach', parts: { '1': 20, '2': 70 } },
      { id: 3, name: 'Cate', percent: null, band: 'unknown', parts: {} },
    ] as WorkResult['results'],
  });
  const on = (outcome: number | null) => ({ key: 'k', label: 'x', name: 'x', topic: 7, outcome });
  expect(pickedFor(d, on(71), 'support').map((l) => l.name)).toEqual(['Amina']);
  expect(pickedFor(d, on(70), 'challenge').map((l) => l.name)).toEqual(['Amina']);
  expect(pickedFor(d, null, 'support').map((l) => l.name)).toEqual(['Brian']);
});

test('work judged by level alone says so, and never that nobody was marked', () => {
  const d = result({
    learners: 3, questions: [ask('1', {})], summary: { ...work.summary, marked: 0, average: null },
    results: [
      { id: 1, name: 'Amina', percent: null, band: 'unknown', parts: { '1': 100 } },
      { id: 2, name: 'Brian', percent: null, band: 'unknown', parts: { '1': 0 } },
      { id: 3, name: 'Cate', percent: null, band: 'unknown', parts: {} },
    ] as WorkResult['results'],
  });
  expect(markedLine(d)).toBe('Marked 12 Feb 2027 · 2 of 3 learners judged by level, so there are no percentages. The 1 not judged is left out, never counted as zero.');
  expect([100, 0, null].map((p) => partWords(d, p))).toEqual(['Shown', 'Not shown yet', 'Not judged']);
  expect(byLevel(work)).toBe(false);
  expect([partWords(work, 40), partWords(work, null)]).toEqual(['40%', 'Not marked']);
});
