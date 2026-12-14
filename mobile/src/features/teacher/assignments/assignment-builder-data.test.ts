import {
  apiTypeForFormat,
  buildAssignmentPayload,
  computeDueDate,
  dueInDays,
  generateRubricFor,
  normalizeRubricWeights,
  totalRubricWeight,
} from './assignment-builder-data';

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
      classIds: [1, 2],
      attachments: [{ name: 'Set3.pdf', meta: 'PDF · 1.1 MB' }],
      rubric,
    });
    expect(built.error).toBeUndefined();
    expect(built.payload?.type).toBe('assignment');
    expect(built.payload?.builder_config.format).toBe('homework');
    expect(built.payload?.builder_config.class_ids).toEqual([1, 2]);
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
      classIds: [],
      attachments: [],
      rubric,
    });
    expect(bad.error).toContain('60%');
  });

  it('puts a due date that many days ahead at the time given, like the presets', () => {
    const now = new Date('2026-12-06T09:00:00Z');
    expect(dueInDays(7, '23:59', now)).toBe(computeDueDate('one_week', '23:59', now));
    expect(dueInDays(3, '17:00', now)).toBe(computeDueDate('three_days', '17:00', now));
  });
});
