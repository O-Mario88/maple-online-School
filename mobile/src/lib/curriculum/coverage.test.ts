import {
  cellDetail,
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
  type CoverageCell,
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
    expect(outcomeBadge(outcome({ missing: false, resources: 1 }))).toEqual({ label: 'Covered', tone: 'good' });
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
