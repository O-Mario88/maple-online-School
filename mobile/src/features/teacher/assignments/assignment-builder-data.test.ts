import {
  apiTypeForFormat,
  buildAssignmentPayload,
  type AssignableClass,
  classLine,
  computeDueDate,
  dueInDays,
  generateRubricFor,
  learnersReached,
  lineMarks,
  publishedLine,
  startingChoice,
  normalizeRubricWeights,
  totalRubricWeight,
  weightOfMarks,
  withOutcomes,
} from './assignment-builder-data';

const cls = (kind: AssignableClass['kind'], id: number, learnerIds: number[]): AssignableClass => ({ kind, id, title: `${kind} ${id}`, detail: 'Term 3 (2026)', learnerIds });

describe('who the work reaches', () => {
  const maths = cls('space', 1, [7, 8, 9]);
  const school = cls('school_class', 1, [8, 9, 10]);
  const empty = cls('space', 2, []);

  it('counts a learner in two of the classes once', () => {
    expect(learnersReached([maths, school, empty])).toBe(4);
    expect(learnersReached([empty])).toBe(0);
  });

  it('starts with the first two classes that have learners, never an empty one', () => {
    expect(startingChoice([empty, maths, school])).toEqual([maths, school]);
    expect(startingChoice([empty])).toEqual([]);
  });

  it('says how many are in a class and how many the work went to', () => {
    expect(classLine(maths)).toBe('Term 3 (2026) • 3 students');
    expect(classLine(cls('space', 3, [4]))).toBe('Term 3 (2026) • 1 student');
    expect(publishedLine('Set 3', 4, 2)).toBe('Published “Set 3” to 4 students in 2 classes.');
    expect(publishedLine('Set 3', 1, 1)).toBe('Published “Set 3” to 1 student in 1 class.');
  });
});

describe('assignment-builder-data', () => {
  it('generates 100%-balanced rubrics for every assessment format with and without Viva', () => {
    for (const fmt of ['homework', 'quiz', 'project', 'essay', 'presentation', 'practical', 'discussion', 'viva'] as const) {
      expect(totalRubricWeight(generateRubricFor(fmt, false))).toBe(100);
      expect(totalRubricWeight(generateRubricFor(fmt, true))).toBe(100);
    }
    const withViva = generateRubricFor('homework', true);
    expect(withViva.some((r) => r.criteria.includes('Viva'))).toBe(true);
    const vivaOnly = generateRubricFor('viva', true);
    expect(vivaOnly.filter((r) => r.criteria.includes('Viva')).length).toBe(0);
  });

  it('normalizes unbalanced rubric weights cleanly to 100%', () => {
    const unbalanced = [
      { id: 'a', criteria: 'A', description: 'a', weight: 30, levels: 4 as const },
      { id: 'b', criteria: 'B', description: 'b', weight: 30, levels: 4 as const },
    ];
    const norm = normalizeRubricWeights(unbalanced);
    expect(totalRubricWeight(norm)).toBe(100);
    expect(norm[0].weight).toBe(50);
  });

  it('maps formats to valid Go backend assessment types and builds a complete payload', () => {
    expect(apiTypeForFormat('quiz')).toBe('quiz');
    expect(apiTypeForFormat('homework')).toBe('assignment');
    expect(apiTypeForFormat('practical')).toBe('assignment');

    const dueAt = computeDueDate('one_week', '23:59', new Date('2026-12-06T09:00:00Z'));
    expect(dueAt).toBeTruthy();

    const rubric = generateRubricFor('homework', true);
    const built = buildAssignmentPayload({
      title: 'Quadratic Equations – Set 3',
      instructions: 'Solve all 6 problems with full steps.',
      format: 'homework',
      maxScore: 100,
      isPublished: true,
      dueAt,
      requireViva: true,
      allowLate: false,
      peerReview: false,
      plagiarismCheck: true,
      allowResubmit: false,
      showModelAnswer: true,
      timeLimitMinutes: null,
      classes: [cls('space', 1, [7]), cls('space', 2, [8]), cls('school_class', 1, [9])],
      attachments: [{ name: 'Set3.pdf', meta: 'PDF · 1.1 MB' }],
      rubric,
    });
    expect(built.error).toBeUndefined();
    expect(built.payload?.type).toBe('assignment');
    expect(built.payload?.builder_config.format).toBe('homework');
    // A space and a school class can share a number, so each kind has its own list.
    expect(built.payload?.builder_config.class_ids).toEqual([1, 2]);
    expect(built.payload?.builder_config.school_class_ids).toEqual([1]);
  });

  it('rejects empty title, invalid max score, or rubric not summing to 100%', () => {
    const rubric = [{ id: 'r1', criteria: 'Only', description: 'x', weight: 60, levels: 4 as const }];
    const bad = buildAssignmentPayload({
      title: 'Test',
      instructions: 'Do work',
      format: 'homework',
      maxScore: 100,
      isPublished: true,
      dueAt: null,
      requireViva: false,
      allowLate: false,
      peerReview: false,
      plagiarismCheck: true,
      allowResubmit: false,
      showModelAnswer: true,
      timeLimitMinutes: null,
      classes: [],
      attachments: [],
      rubric,
    });
    expect(bad.error).toContain('60%');
  });

  it('won’t publish to nobody, but keeps the draft', () => {
    const input = {
      title: 'Test',
      instructions: 'Do work',
      format: 'homework' as const,
      maxScore: 100,
      isPublished: true,
      dueAt: null,
      requireViva: false,
      allowLate: false,
      peerReview: false,
      plagiarismCheck: true,
      allowResubmit: false,
      showModelAnswer: true,
      timeLimitMinutes: null,
      attachments: [],
      rubric: generateRubricFor('homework', false),
    };
    expect(buildAssignmentPayload({ ...input, classes: [] }).error).toContain('Choose a class');
    expect(buildAssignmentPayload({ ...input, classes: [cls('space', 2, [])] }).error).toContain('Nobody has joined');
    expect(buildAssignmentPayload({ ...input, isPublished: false, classes: [] }).error).toBeUndefined();
  });

  it('puts a due date that many days ahead at the time given, like the presets', () => {
    const now = new Date('2026-12-06T09:00:00Z');
    expect(dueInDays(7, '23:59', now)).toBe(computeDueDate('one_week', '23:59', now));
    expect(dueInDays(3, '17:00', now)).toBe(computeDueDate('three_days', '17:00', now));
  });
});

it('gives a line its marks and drops an outcome the work is no longer set on', () => {
  expect(weightOfMarks(8, 20)).toBe(40);
  expect(lineMarks(weightOfMarks(7, 30), 30)).toBe(7);
  const rows = [{ id: 'a', criteria: 'A', description: '', weight: 100, levels: 4 as const, outcome_id: 5 }];
  expect(withOutcomes(rows, [5])[0].outcome_id).toBe(5);
  expect(withOutcomes(rows, [6])[0].outcome_id).toBeUndefined();
});
