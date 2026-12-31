import {
  dueLabel,
  fitsKind,
  gapDetail,
  levelsLabel,
  openTasksFirst,
  starterType,
  subjectGapLine,
  taskPlacement,
  taskProblem,
  taskTitle,
  type ContentGap,
  type ContentTask,
} from './content';

const gap = (over: Partial<ContentGap> = {}): ContentGap => ({
  topic_id: 1,
  topic_name: 'Number Bases',
  kind: 'notes',
  status: 'missing',
  outcomes: [
    { id: 10, code: 'a', description: 'Understand bases' },
    { id: 11, code: 'b', description: 'Apply bases' },
  ],
  assignable: true,
  task: null,
  ...over,
});

const task = (over: Partial<ContentTask> = {}): ContentTask => ({
  id: 1,
  class: { id: 11, name: 'S1' },
  subject: { id: 2, name: 'Mathematics' },
  topic: { id: 1, name: 'Number Bases' },
  kind: 'notes',
  book: '',
  outcomes: [],
  brief: 'Notes with worked examples.',
  due_on: null,
  assignee: { id: 5, name: 'Sarah N.' },
  assigned_by_name: 'Amina Kato',
  created_at: '2026-12-06T10:00:00Z',
  stage: 'assigned',
  closing_reason: '',
  closed_by_name: '',
  closed_at: null,
  item: null,
  review: null,
  candidates: [],
  ...over,
});

describe('the content development queue', () => {
  it('sums a subject up by its gaps and the ones a teacher is working on', () => {
    const working = gap({ task: { id: 3, stage: 'in_review', assignee: { id: 5, name: 'Sarah N.' }, due_on: null } });
    expect(subjectGapLine({ topics: 2, gaps: [gap(), working, gap({ assignable: false })] })).toBe('3 gaps · 1 with a teacher · 1 Maple writes');
    expect(subjectGapLine({ topics: 1, gaps: [gap()] })).toBe('1 gap');
    expect(subjectGapLine({ topics: 1, gaps: [] })).toBe('No gaps');
    expect(subjectGapLine({ topics: 0, gaps: [] })).toBe('No topics recorded yet');
  });

  it('says which outcomes a gap leaves and who is working on it', () => {
    expect(gapDetail(gap())).toBe('Outcomes a, b uncovered');
    expect(gapDetail(gap({ outcomes: [] }))).toBe('The whole topic');
    expect(gapDetail(gap({ assignable: false }))).toBe('Outcomes a, b uncovered · written by Maple’s admins');
    const working = gap({ task: { id: 3, stage: 'changes_requested', assignee: { id: 5, name: 'Sarah N.' }, due_on: '2026-12-20' } });
    expect(gapDetail(working)).toBe('Outcomes a, b uncovered · Sarah N. · Due 20 Dec 2026');
    expect(gapDetail(gap({ kind: 'paper_questions', assignable: false }))).toBe('Outcomes a, b uncovered · added by Maple’s admins from UNEB past papers');
  });

  it('checks a task before it is sent', () => {
    const ok = { teacher: 5, outcomes: [10], brief: 'Notes with worked examples.', due: '', gapHasOutcomes: true, today: '2026-12-06' };
    expect(taskProblem(ok)).toBeNull();
    expect(taskProblem({ ...ok, teacher: null })).toBe('Choose a teacher.');
    expect(taskProblem({ ...ok, outcomes: [] })).toBe('Choose the outcomes the teacher should cover.');
    expect(taskProblem({ ...ok, outcomes: [], gapHasOutcomes: false })).toBeNull();
    expect(taskProblem({ ...ok, brief: 'Notes' })).toBe('Say in 10 to 1,000 characters what the teacher should write.');
    expect(taskProblem({ ...ok, due: '6 Dec' })).toBe('Give the due date as YYYY-MM-DD.');
    expect(taskProblem({ ...ok, due: '2026-12-05' })).toBe('The due date has gone by.');
    expect(taskProblem({ ...ok, due: '2026-12-06' })).toBeNull();
  });

  it('starts a task with a library type of its kind, and knows which types answer it', () => {
    expect(starterType('books')).toBe('textbook');
    expect(starterType('assessments')).toBe('mock_exam');
    expect(fitsKind('assignments', 'worksheet')).toBe(true);
    expect(fitsKind('notes', 'slides')).toBe(true);
    expect(fitsKind('notes', 'video')).toBe(false);
  });

  it('asks a chapter of a book for the book’s own library type, and names the book in its title', () => {
    expect(starterType('books', 'learners_book')).toBe('textbook');
    expect(starterType('books', 'teachers_guide')).toBe('teacher_guide');
    expect(fitsKind('books', 'teacher_guide', 'teachers_guide')).toBe(true);
    expect(fitsKind('books', 'textbook', 'teachers_guide')).toBe(false);
    expect(fitsKind('books', 'pdf', 'learners_book')).toBe(false);
    expect(fitsKind('books', 'pdf')).toBe(true);
    expect(taskTitle(task({ kind: 'books', book: 'teachers_guide' }))).toBe('Teacher’s guide chapter · Number Bases');
    expect(taskTitle(task({ kind: 'books', book: 'learners_book' }))).toBe('Learner’s book chapter · Number Bases');
    expect(taskTitle(task())).toBe('Notes · Number Bases');
  });

  it('places what answers a task on its class, subject, topic and outcomes', () => {
    const asked = task({ outcomes: [{ id: 10, code: 'a', description: 'Understand bases' }] });

    expect(taskPlacement(asked)).toEqual({ classLevel: 11, subject: 2, topic: 1, outcomes: [10], supplementary: false, supplementaryName: '' });
  });

  it('lists open tasks before closed ones, newest first within each', () => {
    const tasks = [
      task({ id: 1, stage: 'published', created_at: '2026-12-06T09:00:00Z' }),
      task({ id: 2, stage: 'assigned', created_at: '2026-12-01T09:00:00Z' }),
      task({ id: 3, stage: 'declined', created_at: '2026-12-07T09:00:00Z' }),
      task({ id: 4, stage: 'in_review', created_at: '2026-12-05T09:00:00Z' }),
    ];
    expect(openTasksFirst(tasks).map((t) => t.id)).toEqual([4, 2, 3, 1]);
  });

  it('reads dates and levels in words', () => {
    expect(dueLabel('2026-12-20')).toBe('Due 20 Dec 2026');
    expect(dueLabel(null)).toBe('No due date');
    expect(levelsLabel(['lower_secondary', 'a_level', 'other'])).toBe('Lower Secondary, A Level, other');
    expect(levelsLabel([])).toBe('Levels not given');
  });
});
