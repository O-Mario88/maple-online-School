import {
  blankWeek,
  groupSchemes,
  mapleBooks,
  planInput,
  planProblem,
  resourceLabel,
  reviewProblem,
  schemeLine,
  schemeToPlan,
  STATUS,
  toWeekInputs,
  toggleId,
  weekTopic,
  weeksProblem,
  withTopic,
  type LessonPlan,
  type Scheme,
  type SchemeSummary,
  type SchemeWeek,
  type SchemeWeekInput,
} from './schemes';

const summary = (over: Partial<SchemeSummary>): SchemeSummary => ({
  id: 1,
  school_id: 1,
  school_name: 'Kampala Hill',
  term_name: 'Term 1',
  class_name: 'S1',
  subject_name: 'Geography',
  author_name: 'Sarah N.',
  status: 'draft',
  weeks: 0,
  lessons: 0,
  mine: true,
  updated_at: '2026-12-01T10:00:00Z',
  ...over,
});

const week = (over: Partial<SchemeWeek>): SchemeWeek => ({
  id: 10,
  week: 1,
  topic_id: 5,
  topic_name: 'Map Reading',
  supplementary_topic: '',
  subtopic: '',
  competency: '',
  learning_activities: '',
  teaching_resources: '',
  assessment_methods: '',
  periods: null,
  reflection: '',
  outcome_ids: [1, 2],
  element_ids: [],
  lessons: [],
  ...over,
});

describe('STATUS', () => {
  it('names every status in words a teacher reads, with a tone', () => {
    expect(STATUS.draft.label).toBe('Draft');
    expect(STATUS.submitted.label).toBe('Waiting for Approval');
    expect(STATUS.approved).toEqual({ label: 'Approved', tone: 'good' });
    expect(STATUS.changes_requested).toEqual({ label: 'Changes Requested', tone: 'warning' });
  });
});

describe('groupSchemes', () => {
  it('puts colleagues’ submitted schemes first for an approver, then their own, then the rest of the school’s', () => {
    const waiting = summary({ id: 2, mine: false, status: 'submitted' });
    const mine = summary({ id: 3, status: 'submitted' });
    const other = summary({ id: 4, mine: false, status: 'approved' });
    expect(groupSchemes([other, mine, waiting])).toEqual({ waiting: [waiting], mine: [mine], school: [other] });
  });
});

describe('schemeToPlan', () => {
  it('is the teacher’s own latest scheme, before one waiting for approval, and none when they have none', () => {
    const [old, latest, sent] = [summary({ id: 3 }), summary({ id: 5, status: 'approved' }), summary({ id: 9, status: 'submitted' })];
    expect(schemeToPlan([old, sent, latest, summary({ id: 12, mine: false })])).toBe(5);
    expect(schemeToPlan([sent])).toBe(9);
    expect(schemeToPlan([summary({ mine: false })])).toBeNull();
  });
});

describe('schemeLine', () => {
  it('says the term, how many weeks and lesson plans, and whose it is when it is not the reader’s', () => {
    expect(schemeLine(summary({ weeks: 1, lessons: 0 }))).toBe('Term 1 · 1 week · No lesson plans');
    expect(schemeLine(summary({ weeks: 12, lessons: 3, mine: false }))).toBe('Term 1 · 12 weeks · 3 lesson plans · Sarah N.');
  });
});

describe('weekTopic', () => {
  it('names the official topic, or the supplementary one as such', () => {
    expect(weekTopic(week({}))).toBe('Map Reading');
    expect(weekTopic(week({ topic_id: null, topic_name: '', supplementary_topic: 'Our district' }))).toBe('Our district (supplementary)');
  });
});

describe('toWeekInputs', () => {
  it('turns weeks back into what the server saves, without their names or lessons', () => {
    const [input] = toWeekInputs([week({ lessons: [{ id: 1, title: 'A', updated_at: '' }] })]);
    expect(input).toEqual({
      id: 10,
      week: 1,
      topic_id: 5,
      supplementary_topic: '',
      subtopic: '',
      competency: '',
      learning_activities: '',
      teaching_resources: '',
      assessment_methods: '',
      periods: null,
      reflection: '',
      outcome_ids: [1, 2],
      element_ids: [],
    });
  });
});

describe('blankWeek', () => {
  it('adds the week after the last, never past week 20', () => {
    expect(blankWeek([]).week).toBe(1);
    expect(blankWeek(toWeekInputs([week({ week: 3 }), week({ week: 7 })])).week).toBe(8);
    expect(blankWeek(toWeekInputs([week({ week: 20 })])).week).toBe(20);
    expect(blankWeek([]).id).toBeUndefined();
  });
});

describe('withTopic', () => {
  const topics: Scheme['topics'] = [
    {
      id: 5,
      name: 'Map Reading',
      choice: null,
      constructs: null,
      outcomes: [
        { id: 1, code: 'a', description: 'Reads a scale' },
        { id: 2, code: 'b', description: 'Gives a grid reference' },
      ],
      chapter: null,
      guide: null,
    },
    { id: 6, name: 'Weather', choice: null, constructs: null, outcomes: [{ id: 3, code: 'a', description: 'Records the weather' }], chapter: null, guide: null },
  ];
  it('covers all of a newly chosen topic’s outcomes, and a supplementary topic none', () => {
    const w = toWeekInputs([week({})])[0];
    expect(withTopic(w, 6, topics)).toMatchObject({ topic_id: 6, outcome_ids: [3], supplementary_topic: '' });
    expect(withTopic(w, null, topics)).toMatchObject({ topic_id: null, outcome_ids: [] });
    expect(w.topic_id).toBe(5);
  });
});

describe('weeksProblem', () => {
  const ok: SchemeWeekInput = toWeekInputs([week({})])[0];
  it('finds what the server would refuse, naming the week', () => {
    expect(weeksProblem([ok])).toBeNull();
    expect(weeksProblem([{ ...ok, week: 21 }])).toBe('Week 21: a week is numbered 1 to 20.');
    expect(weeksProblem([{ ...ok, topic_id: null, outcome_ids: [] }])).toBe('Week 1: choose the week’s topic, or name a supplementary topic.');
    expect(weeksProblem([{ ...ok, supplementary_topic: 'Extra' }])).toBe('Week 1: a week is on an official topic or a supplementary one, not both.');
    expect(weeksProblem([{ ...ok, periods: 41 }])).toBe('Week 1: a week has at most 40 periods.');
  });
});

describe('toggleId', () => {
  it('adds or removes an id without changing the list it was given', () => {
    const ids = [1, 2];
    expect(toggleId(ids, 3)).toEqual([1, 2, 3]);
    expect(toggleId(ids, 1)).toEqual([2]);
    expect(ids).toEqual([1, 2]);
  });
});

describe('reviewProblem', () => {
  it('asks for a note only when changes are requested', () => {
    expect(reviewProblem('approve', '')).toBeNull();
    expect(reviewProblem('request_changes', '  ')).toBe('Say what should change.');
    expect(reviewProblem('request_changes', 'Add a practical week.')).toBeNull();
  });
});

describe('lesson plans', () => {
  const plan = {
    id: 1,
    title: 'Reading a scale',
    strategies: ['demonstration'],
    minutes: 80,
    prior_learning: '',
    introduction: '',
    activities: 'Pairs measure distances.',
    facilitation: '',
    application: '',
    assessment: '',
    reflection: '',
    follow_up: '',
    outcome_ids: [1],
    resources: [{ kind: 'exercise', id: '9', title: 'Grid references', detail: 'standard' }],
  } as LessonPlan;

  it('turns a plan back into what the server saves', () => {
    expect(planInput(plan)).toMatchObject({ title: 'Reading a scale', minutes: 80, outcome_ids: [1], resources: [{ kind: 'exercise', id: '9' }] });
  });

  it('needs a title and a sensible length', () => {
    expect(planProblem(planInput(plan))).toBeNull();
    expect(planProblem({ ...planInput(plan), title: ' ' })).toBe('Give the lesson a title.');
    expect(planProblem({ ...planInput(plan), minutes: 500 })).toBe('A lesson lasts 1 to 240 minutes.');
  });

  it('labels a resource by what it is', () => {
    expect(resourceLabel({ kind: 'library_item', id: 'x', title: 'Map notes', detail: 'notes' })).toBe('Library · Map notes');
    expect(resourceLabel({ kind: 'activity', id: '1', title: 'Mapping our school', detail: 'integration' })).toBe('Activity of Integration · Mapping our school');
    expect(resourceLabel({ kind: 'activity', id: '2', title: 'Rain gauge', detail: 'practical' })).toBe('Practical · Rain gauge');
    expect(resourceLabel({ kind: 'exercise', id: '9', title: 'Grid references', detail: 'standard' })).toBe('Exercise · Grid references');
  });
});

describe('mapleBooks', () => {
  it('offers the topic’s approved learner’s book chapter, then its teacher’s guide chapter', () => {
    const chapter = { id: 'c', title: 'Map Reading: learner’s book chapter' };
    const guide = { id: 'g', title: 'Map Reading: teacher’s guide chapter' };
    expect(mapleBooks({ chapter, guide })).toEqual([
      { id: 'c', title: chapter.title, kind: 'Learner’s book chapter' },
      { id: 'g', title: guide.title, kind: 'Teacher’s guide chapter · For teachers only' },
    ]);
    expect(mapleBooks({ chapter: null, guide })).toEqual([{ id: 'g', title: guide.title, kind: 'Teacher’s guide chapter · For teachers only' }]);
    expect(mapleBooks({ chapter: null, guide: null })).toEqual([]);
    expect(mapleBooks(undefined)).toEqual([]);
  });
});
