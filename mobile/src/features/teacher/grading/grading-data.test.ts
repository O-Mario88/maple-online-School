import { speedGrader } from '@/mock/teacher-speed-grader';
import { teacherHome } from '@/mock/teacher-home';

import {
  criterionMaxes,
  filterQueue,
  fromApi,
  fromMock,
  gradeBand,
  initialRubricFor,
  RACE_DEFS,
  RUBRIC_DEFS,
  levelsToSave,
  outcomeLevels,
  rubricFor,
  leftToMark,
  openingMark,
  sumRubric,
  UNSCORED_BAND,
} from './grading-data';

describe('teacher grading speed-grader helpers', () => {
  it('scales rubric maximums cleanly to any max score', () => {
    expect(criterionMaxes(100)).toEqual({ correctness: 40, method: 30, communication: 20, presentation: 10 });
    expect(criterionMaxes(50)).toEqual({ correctness: 20, method: 15, communication: 10, presentation: 5 });
  });

  it('marks work done in the Assignment Workspace with RACE, an even share each', () => {
    const [sample] = fromMock(speedGrader).submissions;
    const handIn = { solution: 'F = ma', finalAnswer: '9 m/s²', graph: '', code: '', codeLanguage: '', files: [] };
    const fresh = { ...sample, handIn, score: null, suggestedScore: null, maxScore: 20, rubricScores: {} };
    expect(rubricFor(fresh)).toBe(RACE_DEFS);
    expect(criterionMaxes(20, RACE_DEFS)).toEqual({ relevance: 5, accuracy: 5, coherence: 5, excellence: 5 });
    expect(criterionMaxes(22, RACE_DEFS)).toEqual({ relevance: 6, accuracy: 6, coherence: 5, excellence: 5 });
    const marked = { ...fresh, score: 18, rubricScores: { relevance: 5, accuracy: 3, coherence: 5, excellence: 5 } };
    expect(initialRubricFor(marked)).toEqual(marked.rubricScores);
    expect(sumRubric(initialRubricFor(marked))).toBe(18);
    // A mark kept without its criteria still opens on that mark.
    expect(sumRubric(initialRubricFor({ ...fresh, score: 13 }))).toBe(13);
  });

  it('keeps the rubric work was already marked with, and the general one for everything else', () => {
    const [sample] = fromMock(speedGrader).submissions;
    expect(rubricFor(sample)).toBe(RUBRIC_DEFS);
    const handIn = { solution: 'x', finalAnswer: '', graph: '', code: '', codeLanguage: '', files: [] };
    expect(rubricFor({ ...sample, handIn, rubricScores: { correctness: 8, method: 6, communication: 4, presentation: 2 } })).toBe(RUBRIC_DEFS);
  });

  it('marks with the rubric the teacher wrote, and leaves work marked before it as it was', () => {
    const [sample] = fromMock(speedGrader).submissions;
    const own = [
      { key: 'c1', title: 'Method', description: 'Shows the steps.', weight: 0.6, marks: 12 },
      { key: 'c2', title: 'Answer', description: '', weight: 0.4, marks: 8 },
    ];
    const fresh = { ...sample, score: null, suggestedScore: null, maxScore: 20, rubricScores: {}, ownRubric: own };
    expect(rubricFor(fresh)).toBe(own);
    expect(criterionMaxes(20, own)).toEqual({ c1: 12, c2: 8 });
    expect(leftToMark(own, criterionMaxes(20, own), initialRubricFor(fresh)).map((d) => d.key)).toEqual(['c1', 'c2']);
    expect(initialRubricFor({ ...fresh, rubricScores: { c1: 11, c2: 4 }, score: 15 })).toEqual({ c1: 11, c2: 4 });
    expect(rubricFor({ ...fresh, rubricScores: { relevance: 5, accuracy: 5, coherence: 5, excellence: 5 } })).toBe(RACE_DEFS);
    const single = [{ ...own[0], weight: 1, marks: 20 }];
    expect(initialRubricFor({ ...fresh, ownRubric: single, rubricScores: { c1: 13 }, score: 13 })).toEqual({ c1: 13 });
  });

  it('shares a suggested mark over many small criteria without losing any of it', () => {
    const [sample] = fromMock(speedGrader).submissions;
    const own = Array.from({ length: 20 }, (_, i) => ({ key: `c${i + 1}`, title: `Point ${i + 1}`, description: '', weight: 0.05, marks: 1 }));
    expect(sumRubric(initialRubricFor({ ...sample, score: null, suggestedScore: 8, maxScore: 20, rubricScores: {}, ownRubric: own }))).toBe(8);
  });

  it('computes grade bands cleanly', () => {
    expect(gradeBand(90, 100).label).toBe('A (Excellent)');
    expect(gradeBand(75, 100).label).toBe('B (Good)');
    expect(gradeBand(60, 100).label).toBe('C (Credit)');
    expect(gradeBand(45, 100).tone).toBe('danger');
    // Real work is called what its learner reads, on the scale the server sends.
    const bands = [{ min: 70, label: 'B (Very Good)', level: 'Very Good', verdict: 'Very good work', tone: 'good' as const }];
    expect(gradeBand(15, 20, bands).label).toBe('B (Very Good)');
  });

  it('marks everyone in a set by the same criteria', () => {
    const [sample] = fromMock(speedGrader).submissions;
    const written = [{ key: 'c1', title: 'Method', description: '', weight: 1, marks: 20 }];
    const typed = { ...sample, score: null, rubricScores: {}, handIn: null };
    expect(rubricFor(typed)).toBe(RUBRIC_DEFS);
    expect(rubricFor({ ...typed, race: true })).toBe(RACE_DEFS);
    expect(rubricFor({ ...typed, race: true, ownRubric: written })).toBe(written);
    // Work already marked stays as it was marked.
    expect(rubricFor({ ...typed, race: true, rubricScores: { correctness: 8 } })).toBe(RUBRIC_DEFS);
  });

  it('converts API payload, hydrates rubric scores, and filters queue', () => {
    const vm = fromApi({
      assignments: [
        {
          id: 1,
          title: 'Quadratic Equations – Problem Set 2',
          instructions: 'Show all steps.',
          max_score: 100,
          due_at: '2026-10-31T23:59:00Z',
          total_submissions: 2,
          graded_count: 1,
          paper: null, peer_review: false,
        },
      ],
      active_assignment: {
        id: 1,
        title: 'Quadratic Equations – Problem Set 2',
        instructions: 'Show all steps.',
        max_score: 100,
        due_at: '2026-10-31T23:59:00Z',
        total_submissions: 2,
        graded_count: 1,
          paper: null, peer_review: false,
      },
      assistant: false,
      counts: { to_grade: 1, graded: 1, total: 2, waiting: 1 },
      submissions: [
        {
          id: 10,
          assessment_id: 1,
          student_id: 101,
          student_name: 'Amina K.',
          student_email: 'amina@maple.test',
          avatar_url: '',
          status: 'needs_review',
          submitted_at: '2026-10-28T10:14:00Z',
          filename: 'Amina.pdf',
          answer_text: 'Solved all 3 problems.',
          solution: '',
          final_answer: '',
          graph: '',
          code: '',
          code_language: '',
          files: [],
          steps: [],
          score: null,
          suggested_score: null,
          max_score: 100,
          feedback: '',
          graded_at: null,
          rubric_scores: {},
          quick_comments: [],
          version: 0,
          levels: {},
          draft: null,
          suggestion: null,
          returns: [],
          attempts: [], originality: null, peer_reviews: [], reviews_given: 0,
        },
        {
          id: 11,
          assessment_id: 1,
          student_id: 102,
          student_name: 'Peter K.',
          student_email: 'peter@maple.test',
          avatar_url: '',
          status: 'graded',
          submitted_at: '2026-10-28T09:00:00Z',
          filename: 'Peter.pdf',
          answer_text: 'Done.',
          solution: '',
          final_answer: '',
          graph: '',
          code: '',
          code_language: '',
          files: [],
          steps: [],
          score: 82,
          suggested_score: null,
          max_score: 100,
          feedback: 'Well done!',
          graded_at: '2026-10-28T12:00:00Z',
          rubric_scores: { correctness: 34, method: 24, communication: 16, presentation: 8 },
          quick_comments: ['Well done!'],
          version: 0,
          levels: {},
          draft: null,
          suggestion: null,
          returns: [],
          attempts: [], originality: null, peer_reviews: [], reviews_given: 0,
        },
      ],
    });

    expect(filterQueue(vm.submissions, 'toGrade', '').map((s) => s.studentName)).toEqual(['Amina K.']);
    expect(filterQueue(vm.submissions, 'graded', '').map((s) => s.studentName)).toEqual(['Peter K.']);
    expect(filterQueue(vm.submissions, 'all', 'peter').map((s) => s.studentName)).toEqual(['Peter K.']);
    expect(sumRubric(initialRubricFor(vm.submissions[1]))).toBe(82);
  });
});

describe('the Speed-Grader sample', () => {
  it("lists the teacher's other work waiting to be marked beside this set, and takes the board's due date", () => {
    const vm = fromMock(speedGrader, '2026-12-20T20:59:00.000Z');
    expect(vm.assignments.map((a) => [a.title, a.gradedCount, a.totalSubmissions])).toEqual([
      ['Quadratic Equations – Problem Set 2', 2, 10],
      ['Quadratic Equations – Problem Set 1', 0, 3],
      ['Chemical Reactions — Quick Concept Quiz', 0, 1],
    ]);
    expect(vm.activeAssignment?.dueAt).toBe('2026-12-20T20:59:00.000Z');
  });

  it("adds up to the home's submissions waiting", () => {
    const vm = fromMock(speedGrader);
    const waiting = vm.assignments.reduce((n, a) => n + a.totalSubmissions - a.gradedCount, 0);
    const marking = teacherHome.queue.find((a) => a.go === '/teach/grading');
    expect(marking?.detail).toBe(`${waiting} submissions waiting`);
  });
});

describe('the board and the other teacher samples', () => {
  const { assignmentBuilder } = jest.requireActual('@/mock/teacher-assignment-new');
  const card = (title: string) => assignmentBuilder.assignments.find((a: { title: string }) => a.title === title);

  it("gives Problem Set 2 the grader's wording", () => {
    expect(card(speedGrader.title)?.instructions).toBe(speedGrader.prompt);
  });

  it("has Problem Set 1 overdue, as the home's overdue marking", () => {
    expect(card('Quadratic Equations – Problem Set 1')?.dueInDays).toBeLessThan(0);
  });

  it('keeps what a learner handed in from their workspace, and nothing for other work', () => {
    const page = (over: object) => ({ assignments: [], active_assignment: null, counts: { to_grade: 1, graded: 0, total: 1 }, submissions: [{ id: 1, assessment_id: 1, student_id: 1, student_name: 'Daniel', student_email: '', avatar_url: '', status: 'needs_review', submitted_at: null, filename: '', answer_text: 'x', solution: '', final_answer: '', graph: '', code: '', code_language: '', files: [], steps: [], score: null, suggested_score: null, max_score: 20, feedback: '', graded_at: null, rubric_scores: {}, quick_comments: [], returns: [], attempts: [], originality: null, peer_reviews: [], reviews_given: 0, ...over }] }) as unknown as Parameters<typeof fromApi>[0];

    const typed = fromApi(page({ solution: 'Area', files: [{ key: 'scans', name: 'Pages.pdf', kind: 'image', size_bytes: 900, path: '/p' }] })).submissions[0].handIn;

    expect(typed).toMatchObject({ solution: 'Area', files: [{ name: 'Pages.pdf', sizeBytes: 900, path: '/p' }] });
    expect(fromApi(page({})).submissions[0].handIn).toBeNull();
  });
});

/**
 * The audit of 24 December 2026 (F-49) found every unmarked hand-in opening already scored at 78 of
 * 100 with Save ready: the starting share the sample is drawn with had been left in the real page.
 * A mark is the teacher's judgement, so work nobody has marked opens with nothing scored.
 */
describe('work nobody has marked yet', () => {
  const unmarked = (over: Record<string, unknown> = {}) =>
    fromApi({
      assignments: [{ id: 1, title: 'Profit and loss', instructions: '', max_score: 100, due_at: null, total_submissions: 1, graded_count: 0, paper: null, peer_review: false }],
      active_assignment: { id: 1, title: 'Profit and loss', instructions: '', max_score: 100, due_at: null, total_submissions: 1, graded_count: 0, paper: null, peer_review: false },
      assistant: false,
      counts: { to_grade: 1, graded: 0, total: 1, waiting: 1 },
      submissions: [
        {
          id: 7,
          assessment_id: 1,
          student_id: 3,
          student_name: 'Amina K.',
          student_email: 'amina@example.test',
          avatar_url: '',
          status: 'needs_review',
          submitted_at: '2026-12-24T08:00:00Z',
          filename: '',
          answer_text: 'My answers.',
          solution: '',
          final_answer: '',
          graph: '',
          code: '',
          code_language: '',
          files: [],
          steps: [],
          score: null,
          suggested_score: null,
          max_score: 100,
          feedback: '',
          graded_at: null,
          rubric_scores: {},
          quick_comments: [],
          version: 0,
          levels: {},
          draft: null,
          suggestion: null,
          returns: [],
          attempts: [], originality: null, peer_reviews: [], reviews_given: 0,
          ...over,
        },
      ],
    }).submissions[0];

  it('opens with no criterion marked, which is not the same as nothing out of forty', () => {
    const sub = unmarked();
    expect(initialRubricFor(sub)).toEqual({});
    expect(leftToMark(RUBRIC_DEFS, criterionMaxes(100), {})).toHaveLength(4);
    expect(leftToMark(RUBRIC_DEFS, criterionMaxes(100), { correctness: 0, method: 4 }).map((d) => d.key)).toEqual(['communication', 'presentation']);
    expect(UNSCORED_BAND).toEqual({ label: 'Not scored yet', tone: 'neutral' });
  });

  it('opens on a suggestion or a mark the server holds, which the teacher may then keep or change', () => {
    const suggested = unmarked({ status: 'ai_scored', suggested_score: 64 });
    expect(sumRubric(initialRubricFor(suggested))).toBe(64);
    expect(leftToMark(RUBRIC_DEFS, criterionMaxes(100), initialRubricFor(suggested))).toEqual([]);
    const marked = unmarked({ status: 'graded', score: 0 });
    expect(initialRubricFor(marked)).toEqual({ correctness: 0, method: 0, communication: 0, presentation: 0 });
  });

  it('leaves the sample as the design draws it, 78 of 100 on the paper waiting for review', () => {
    const [waiting] = fromMock(speedGrader).submissions;
    expect(waiting.status).toBe('needs_review');
    expect(initialRubricFor(waiting)).toEqual({ correctness: 31, method: 23, communication: 16, presentation: 8 });
  });

  it('opens again on the criteria a teacher had marked, and leaves the others unmarked', () => {
    const kept = openingMark({ ...unmarked(), kept: { score: null, feedback: 'Good start.', rubricScores: { correctness: 30, method: 0 }, quickComments: [], reason: '' } });
    expect(kept.rubric).toEqual({ correctness: 30, method: 0 });
    expect(kept.feedback).toBe('Good start.');
  });

  it('leaves unmarked the criteria a suggestion could not judge', () => {
    const own = [
      { key: 'c1', title: 'Method', description: '', weight: 0.6, marks: 12 },
      { key: 'c2', title: 'Answer', description: '', weight: 0.4, marks: 8 },
    ];
    expect(initialRubricFor({ ...unmarked(), ownRubric: own, maxScore: 20, suggestedMarks: { c1: 9 } })).toEqual({ c1: 9 });
  });

  it('never waits for a criterion that carries no marks', () => {
    const defs = [{ key: 'c1', title: 'Method', description: '', weight: 1, marks: 2 }, { key: 'c2', title: 'Layout', description: '', weight: 0, marks: 0 }];
    expect(leftToMark(defs, criterionMaxes(2, defs), { c1: 1 })).toEqual([]);
  });
});

it('shows the level the marks give each outcome, taking lines on one outcome together (audit A09)', () => {
  const profit = { id: 347, text: 'Works out percentage profit' };
  const defs = [
    { key: 'c1', title: 'Correctness', description: '', weight: 0.4, marks: 8, outcome: profit },
    { key: 'c2', title: 'Method', description: '', weight: 0.25, marks: 5, outcome: { id: 348, text: 'Explains the steps' } },
    { key: 'c3', title: 'Check', description: '', weight: 0.1, marks: 2, outcome: profit },
    { key: 'c4', title: 'Layout', description: '', weight: 0.25, marks: 5 },
  ];
  const levels = outcomeLevels(defs, { c1: 7, c2: 4, c3: 0, c4: 5 });
  expect(levels.map((l) => [l.text, l.marks, l.max, l.level.label])).toEqual([
    ['Works out percentage profit', 7, 10, 'Moderate'],
    ['Explains the steps', 4, 5, 'Moderate'],
  ]);
  expect(levelsToSave(levels)).toEqual({ c1: 'developing', c2: 'developing', c3: 'developing' });
  expect(outcomeLevels(defs.slice(3), { c4: 5 })).toEqual([]);
});
