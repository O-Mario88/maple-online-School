import {
  cellDetail,
  classCoverageLine,
  coveredShare,
  developmentPriorities,
  priorityLine,
  COVERAGE_KINDS,
  coverageTone,
  exemptionProblem,
  KIND_LABELS,
  levelClasses,
  outcomeBadge,
  outcomeLine,
  STATUS_LABELS,
  subjectBadge,
  subjectLine,
  topicLine,
  type ClassCoverageTotal,
  type CoverageCell,
  type CoverageGap,
  type OutcomeCoverage,
  type SubjectCoverageSummary,
} from './coverage';
import type { Programme } from './programme';

const summary = (over: Partial<SubjectCoverageSummary> = {}): SubjectCoverageSummary => ({
  id: 3,
  name: 'Biology',
  topics: 4,
  outcomes: 9,
  outcomes_with_resources: 3,
  outcomes_with_practice: 2,
  outcomes_assessed: 1,
  cells: { available: 2, partial: 1, under_review: 0, requires_update: 0, draft: 0, missing: 37, not_applicable: 0 },
  ...over,
});

const outcome = (over: Partial<OutcomeCoverage> = {}): OutcomeCoverage => ({
  id: 1,
  code: '',
  description: 'Names the parts of a cell',
  resources: 0,
  practice: 0,
  assessments: 0,
  learners_with_evidence: 0,
  needs_review: false,
  missing: true,
  covered: false,
  ...over,
});

describe('curriculum coverage', () => {
  it('names every kind and status the server sends', () => {
    expect(COVERAGE_KINDS).toHaveLength(10);
    expect(COVERAGE_KINDS.map((k) => KIND_LABELS[k])).toContain('Activities of Integration');
    expect(KIND_LABELS.videos).toBe('Recorded lessons');
    expect(STATUS_LABELS.partial).toBe('Partially covered');
    expect(coverageTone('available')).toBe('good');
    expect(coverageTone('missing')).toBe('danger');
    expect(coverageTone('requires_update')).toBe('warning');
    expect(coverageTone('not_applicable')).toBe('neutral');
  });

  it('describes a subject by its outcomes, never its resources', () => {
    expect(subjectLine(summary())).toBe('4 topics · 3 of 9 outcomes taught · 2 practised · 1 assessed');
    expect(subjectLine(summary({ topics: 1, outcomes: 0 }))).toBe('1 topic · no learning outcomes recorded yet');
    expect(subjectLine(summary({ topics: 0, outcomes: 0 }))).toBe('No topics recorded yet');
    expect(subjectBadge(summary())).toEqual({ label: '37 missing', tone: 'danger' });
    expect(subjectBadge(summary({ cells: { ...summary().cells, missing: 0, under_review: 2 } }))).toEqual({ label: '2 under review', tone: 'accent' });
    expect(subjectBadge(summary({ cells: { ...summary().cells, missing: 0, partial: 0 } }))).toEqual({ label: 'Covered', tone: 'good' });
    expect(subjectBadge(summary({ topics: 0 }))).toEqual({ label: 'No topics yet', tone: 'neutral' });
  });

  it('says what a cell holds', () => {
    const cell: CoverageCell = { kind: 'books', status: 'partial', counted: 2, pending: 1, exemption: null };
    expect(cellDetail(cell)).toBe('2 counted · 1 waiting');
    expect(cellDetail({ ...cell, counted: 1, pending: 0 })).toBe('1 counted');
    expect(cellDetail({ ...cell, counted: 0, pending: 0 })).toBe('');
    expect(cellDetail({ ...cell, status: 'not_applicable', exemption: { id: 4, reason: 'No practical', whole_subject: true } })).toBe('For every topic');
  });

  it('reads a topic and its outcomes', () => {
    expect(topicLine({ applicable: 9, available: 2 })).toBe('2 of 9 kinds available');
    expect(topicLine({ applicable: 1, available: 0 })).toBe('0 of 1 kind available');
    expect(outcomeLine(outcome({ resources: 2, practice: 1, assessments: 1, learners_with_evidence: 3 }))).toBe(
      '2 resources · 1 practice · 1 assessment · 3 learners with evidence',
    );
    expect(outcomeLine(outcome())).toBe('Nothing teaches, practises or assesses it yet');
    expect(outcomeBadge(outcome({ needs_review: true }))).toEqual({ label: 'Missing', tone: 'danger' });
    expect(outcomeBadge(outcome({ missing: false, needs_review: true, resources: 1 }))).toEqual({ label: 'Needs review', tone: 'warning' });
    expect(outcomeBadge(outcome({ missing: false, assessments: 1 }))).toEqual({ label: 'Partially covered', tone: 'info' });
    expect(outcomeBadge(outcome({ missing: false, resources: 1, practice: 1, assessments: 1, covered: true }))).toEqual({ label: 'Covered', tone: 'good' });
  });

  it('asks for a reason the server accepts', () => {
    expect(exemptionProblem('  ')).toBe('Say why this kind of resource doesn’t apply.');
    expect(exemptionProblem('ok')).toBe('Say why this kind of resource doesn’t apply.');
    expect(exemptionProblem('x'.repeat(501))).toBe('Keep the reason under 500 characters.');
    expect(exemptionProblem('Cells has no practical in the syllabus')).toBeNull();
  });

  it('lists a level’s classes', () => {
    const programme = {
      tracks: [{ levels: [{ id: 2, classes: [{ id: 8, name: 'S1' }, { id: 9, name: 'S2' }] }, { id: 3, classes: [{ id: 1, name: 'P7' }] }] }],
    } as unknown as Programme;
    expect(levelClasses(programme, 2)).toEqual([
      { id: 8, name: 'S1' },
      { id: 9, name: 'S2' },
    ]);
    expect(levelClasses(programme, 7)).toEqual([]);
    expect(levelClasses(undefined, 2)).toEqual([]);
  });
});

describe('the Coverage Centre', () => {
  const total = (over: Partial<ClassCoverageTotal> = {}): ClassCoverageTotal => ({
    id: 7,
    name: 'Primary 4',
    level_id: 2,
    has_curriculum: true,
    curriculum: 'Maple Primary CBC',
    topics: 10,
    outcomes: 40,
    outcomes_covered: 10,
    ...over,
  });

  it('gives a share of outcomes covered, or nothing when there are no outcomes', () => {
    expect(coveredShare({ outcomes: 40, outcomes_covered: 10 })).toBe(0.25);
    expect(coveredShare({ outcomes: 0, outcomes_covered: 0 })).toBeNull();
  });

  it('describes a class by its outcomes, or says why it has no figure', () => {
    expect(classCoverageLine(total())).toBe('10 of 40 outcomes covered · 10 topics');
    expect(classCoverageLine(total({ outcomes: 0, topics: 3 }))).toBe('3 topics · no learning outcomes recorded yet');
    expect(classCoverageLine(total({ has_curriculum: false, topics: 0, outcomes: 0 }))).toBe('No approved curriculum yet');
  });

  it('groups the gaps into the five development priorities, most topics missing first', () => {
    const gaps: CoverageGap[] = [
      { kind: 'books', missing: 50 },
      { kind: 'notes', missing: 4 },
      { kind: 'videos', missing: 12 },
      { kind: 'exercises', missing: 3 },
      { kind: 'paper_questions', missing: 5 },
      { kind: 'integration', missing: 0 },
      { kind: 'projects', missing: 2 },
      { kind: 'practicals', missing: 6 },
      { kind: 'assessments', missing: 9 },
    ];
    expect(developmentPriorities(gaps).map((p) => [p.label, p.missing])).toEqual([
      ['Video lessons', 12],
      ['Practice exercises', 8],
      ['Practical and project resources', 8],
      ['Class notes', 4],
      ['Activities of Integration', 0],
    ]);
  });

  it('names each kind’s gap in a priority, so topics are never counted twice', () => {
    const practice = developmentPriorities([
      { kind: 'exercises', missing: 3 },
      { kind: 'paper_questions', missing: 1 },
    ]).find((p) => p.key === 'practice')!;
    expect(priorityLine(practice)).toBe('3 topics without exercises · 1 topic without past-paper questions');
    const notes = developmentPriorities([{ kind: 'notes', missing: 0 }]).find((p) => p.key === 'notes')!;
    expect(priorityLine(notes)).toBe('Every topic has some');
  });
});
