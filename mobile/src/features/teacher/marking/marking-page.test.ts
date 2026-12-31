/**
 * The figures the marking workspace shows are worked out from the submissions and the marks, never typed: the
 * progress bar, the queue's filters and pages, an assessment's total, and what a correction changes.
 */
import { mock } from '@/mock';

import {
  canAssess,
  cancelRule,
  canConfirmCorrection,
  changeOf,
  correctionOf,
  countsOf,
  filterQueue,
  LEVELS,
  levelsChanged,
  pageOf,
  pagesOf,
  percentOf,
  planDaysProblem,
  type QueueRow,
  statusOf,
  totalOf,
  workloadOf,
  planText,
} from './marking-page';

const row = (over: Partial<QueueRow>): QueueRow => ({ id: 'a', name: 'Daniel Okello', face: null, status: 'assessed', score: 16, max: 20, submitted: '2026-12-24', ...over });

describe('the class’s progress', () => {
  it('counts the sample’s class as the mockup’s head does', () => {
    const rows = mock.teacher.markingWorkspace.learners.map((l) => row({ id: l.id, name: l.name, status: l.status, score: l.score, submitted: l.submitted || null }));
    expect(countsOf(rows)).toEqual({ learners: 50, submitted: 46, marked: 32, awaiting: 14, missing: 4, percent: 70 });
  });

  it('shows no progress for a class with nothing handed in', () => {
    expect(countsOf([row({ status: 'missing', score: null, submitted: null })])).toEqual({ learners: 1, submitted: 0, marked: 0, awaiting: 0, missing: 1, percent: 0 });
  });

  it('counts work returned for improvement as neither marked nor waiting for the teacher', () => {
    const counts = countsOf([row({ status: 'returned', score: null }), row({ id: 'b', status: 'awaiting', score: null })]);
    expect(counts).toMatchObject({ submitted: 2, marked: 0, awaiting: 1 });
  });
});

describe('the sample’s class', () => {
  const sample = mock.teacher.markingWorkspace;
  const standing = (name: string) => sample.learners.find((l) => l.name === name)?.status;

  it('is listed by name, as the server lists a class, and opens on the learner the mockup has open', () => {
    const names = sample.learners.map((l) => l.name);

    expect(names).toEqual([...names].sort());
    expect(sample.learners.find((l) => l.id === sample.opens)?.name).toBe('Daniel Okello');
  });

  it('has the learners at the stages of the learner’s own page where that page shows each of them', () => {
    expect(['Amina Nakato', 'Joel Kiggundu', 'Brian Ssemakula', 'Ruth Akello'].map(standing)).toEqual(['awaiting', 'awaiting', 'awaiting', 'missing']);
  });

  it('has the learners the practice class already holds', () => {
    expect(['Sharon Tumusiime', 'Timothy Wasswa', 'Vivian Zawedde'].map(standing)).toEqual(['assessed', 'awaiting', 'missing']);
  });
});

describe('the queue', () => {
  const rows = [
    row({ id: '1', name: 'Daniel Okello', status: 'assessed' }),
    row({ id: '2', name: 'Grace Nakato', status: 'follow_up', score: 11 }),
    row({ id: '3', name: 'Joshua Kato', status: 'ai_ready', score: null }),
    row({ id: '4', name: 'Samuel Ouma', status: 'resubmitted', score: null }),
    row({ id: '5', name: 'Esther Achieng', status: 'awaiting', score: null }),
    row({ id: '6', name: 'David Mugisha', status: 'missing', score: null, submitted: null }),
  ];
  const ids = (found: readonly QueueRow[]) => found.map((r) => r.id).join('');

  it('filters as the design lists the filters', () => {
    expect(ids(filterQueue(rows, 'all', ''))).toBe('123456');
    expect(ids(filterQueue(rows, 'awaiting', ''))).toBe('345');
    expect(ids(filterQueue(rows, 'ai_ready', ''))).toBe('3');
    expect(ids(filterQueue(rows, 'marked', ''))).toBe('12');
    expect(ids(filterQueue(rows, 'resubmitted', ''))).toBe('4');
    expect(ids(filterQueue(rows, 'follow_up', ''))).toBe('2');
    expect(ids(filterQueue(rows, 'missing', ''))).toBe('6');
    expect(ids(filterQueue(rows, 'returned', ''))).toBe('');
  });

  it('searches by any part of a name, whatever its case', () => {
    expect(ids(filterQueue(rows, 'all', '  kato '))).toBe('23');
    expect(ids(filterQueue(rows, 'marked', 'KATO'))).toBe('2');
  });

  it('pages ten at a time and never past the last page', () => {
    const many = Array.from({ length: 46 }, (_, i) => row({ id: String(i) }));
    expect(pagesOf(many)).toBe(5);
    expect(pageOf(many, 5)).toHaveLength(6);
    expect(pageOf(many, 9)).toHaveLength(6);
    expect(pageOf(many, 0)).toHaveLength(10);
    expect(pagesOf([])).toBe(1);
  });

  it('says where each submission stands', () => {
    expect(statusOf('assessed')).toEqual({ label: 'Assessed', tone: 'good' });
    expect(statusOf('follow_up')).toEqual({ label: 'Follow-up due', tone: 'bad' });
    expect(statusOf('ai_ready')).toEqual({ label: 'AI review ready', tone: 'info' });
    expect(statusOf('missing')).toEqual({ label: 'Missing', tone: 'bad' });
    expect(statusOf('awaiting')).toEqual({ label: 'Awaiting marking', tone: 'quiet' });
  });
});

describe('an assessment’s figures', () => {
  const criteria = mock.teacher.markingWorkspace.assessment.criteria;

  it('adds the marks given out of the marks carried', () => {
    expect(totalOf(criteria.map((c) => c.marks))).toBe(16);
    expect(totalOf(criteria.map((c) => c.max))).toBe(20);
    expect(percentOf(16, 20)).toBe(80);
  });

  it('gives no total while a criterion is unmarked', () => {
    expect(totalOf([3, null, 4])).toBeNull();
    expect(percentOf(null, 20)).toBeNull();
    expect(percentOf(3, 0)).toBeNull();
  });
});

describe('a correction', () => {
  const original = mock.teacher.markingWorkspace.assessment.criteria.map((c) => ({ name: c.name, max: c.max, marks: c.marks }));

  it('shows each criterion’s difference and the totals, as the design’s example does', () => {
    const corrected = [3, 3, 5, 4, 2, 1];
    const c = correctionOf(original, corrected);
    expect(c.rows.map((r) => r.difference)).toEqual([0, 0, 1, 0, 1, 0]);
    expect(c.original).toEqual({ marks: 16, percent: 80 });
    expect(c.revised).toEqual({ marks: 18, percent: 90 });
    expect(c.max).toBe(20);
    expect(c.points).toBe(10);
    expect(c.changed).toBe(true);
  });

  it('is no correction when no mark changes', () => {
    expect(correctionOf(original, [3, 3, 4, 4, 1, 1]).changed).toBe(false);
  });

  it('needs a reason, an explanation and a changed mark before it is confirmed', () => {
    const ready = { reason: 'Marking error', explanation: 'The learner used an alternative valid method.', changed: true };
    expect(canConfirmCorrection(ready)).toBe(true);
    expect(canConfirmCorrection({ ...ready, explanation: '   ' })).toBe(false);
    expect(canConfirmCorrection({ ...ready, reason: '' })).toBe(false);
    expect(canConfirmCorrection({ ...ready, changed: false })).toBe(false);
  });
});

describe('follow-up results', () => {
  it('writes a change in percentage points, and a dash for none', () => {
    expect(changeOf(67, 83)).toBe('+16 pp');
    expect(changeOf(100, 100)).toBe('—');
    expect(changeOf(80, 70)).toBe('−10 pp');
  });

  it('says what cancelling does at each state, and never calls it a failure', () => {
    expect(cancelRule('scheduled')).toEqual({ can: true, says: 'Cancel outstanding activity' });
    expect(cancelRule('in_progress')).toEqual({ can: true, says: 'Cancel requirement and preserve learner work' });
    expect(cancelRule('submitted')).toEqual({ can: false, says: 'Preserve submission and route for review' });
    expect(cancelRule('completed')).toEqual({ can: false, says: 'Retain historical record' });
    expect(cancelRule('assessed')).toEqual({ can: false, says: 'Correct or amend through assessment procedures' });
    expect(cancelRule('cancelled')).toEqual({ can: false, says: 'Read-only history with option to create a replacement' });
    expect(cancelRule('upcoming')).toEqual({ can: true, says: 'Cancel outstanding activity' });
  });
});

describe('a follow-up plan’s workload', () => {
  const resources = mock.teacher.markingWorkspace.followUpPlan.resources;

  it('adds the study and practice the learner does alone, as the design’s 33 minutes', () => {
    expect(workloadOf(resources)).toBe(33);
  });

  it('leaves out sessions and assessments, which are timetabled', () => {
    expect(workloadOf(resources.filter((r) => r.kind === 'Study Squad' || r.kind === 'Independent reassessment'))).toBe(0);
    expect(workloadOf([])).toBe(0);
  });
});

describe('work not handed in', () => {
  it('is missing only once the server says the due date has passed', () => {
    expect(statusOf('not_handed_in')).toEqual({ label: 'Not handed in', tone: 'quiet' });
    const counts = countsOf([row({ status: 'not_handed_in', score: null, submitted: null }), row({ id: 'b', status: 'missing', score: null, submitted: null }), row({ id: 'c' })]);
    expect(counts).toEqual({ learners: 3, submitted: 1, marked: 1, awaiting: 0, missing: 1, percent: 100 });
  });

  it('is found by no filter but All submissions, since nothing is owed yet', () => {
    const rows = [row({ status: 'not_handed_in', score: null, submitted: null })];
    expect(filterQueue(rows, 'all', '')).toHaveLength(1);
    expect(filterQueue(rows, 'missing', '')).toHaveLength(0);
    expect(filterQueue(rows, 'awaiting', '')).toHaveLength(0);
  });
});

describe('the level on each criterion', () => {
  it('names Maple’s three formative levels as the design does', () => {
    expect(LEVELS.map((l) => l.label)).toEqual(['Further practice', 'Developing', 'Demonstrating competency']);
  });

  it('is needed with the marks before work can be marked: the teacher assesses each outcome', () => {
    expect(canAssess({ marks: [3, 4], levels: ['developing', 'demonstrating'] })).toBe(true);
    expect(canAssess({ marks: [3, null], levels: ['developing', 'demonstrating'] })).toBe(false);
    expect(canAssess({ marks: [3, 4], levels: ['developing', null] })).toBe(false);
    expect(canAssess({ marks: [], levels: [] })).toBe(false);
  });

  it('is a change a correction may make on its own', () => {
    const original = [{ name: 'Calculations', max: 6, marks: 4, level: 'developing' as const, outcome: '' }];
    expect(levelsChanged(original, ['developing'])).toBe(false);
    expect(levelsChanged(original, ['demonstrating'])).toBe(true);
  });
});

describe('an overdue follow-up', () => {
  it('can still be cancelled, and is never a failed assessment', () => {
    expect(cancelRule('overdue')).toEqual({ can: true, says: 'Cancel outstanding activity' });
  });
});

describe('the days of a follow-up plan', () => {
  const days = { start: '2026-12-26', deadline: '2026-12-29', reassessment: '2026-12-30', retention: '2027-01-13' };

  it('accepts the design’s four days in order, and a plan with no retention review', () => {
    expect(planDaysProblem(days, true)).toBe('');
    expect(planDaysProblem({ ...days, retention: '' }, true)).toBe('');
  });

  it('needs a start and a deadline', () => {
    expect(planDaysProblem({ ...days, start: '' }, true)).toBe('Give the start date and the completion deadline.');
    expect(planDaysProblem({ ...days, deadline: '' }, true)).toBe('Give the start date and the completion deadline.');
  });

  it('needs a reassessment date for an independent reassessment, and takes none without one', () => {
    expect(planDaysProblem({ ...days, reassessment: '' }, true)).toBe('Give the reassessment date for the independent reassessment.');
    expect(planDaysProblem(days, false)).toBe('A reassessment date needs an independent reassessment among the resources: choose one, or clear the date.');
    expect(planDaysProblem({ ...days, reassessment: '' }, false)).toBe('');
  });

  it('keeps the days that are given in order', () => {
    const order = 'The dates must run in order: start, deadline, reassessment, retention review.';
    expect(planDaysProblem({ ...days, deadline: '2026-12-25' }, true)).toBe(order);
    expect(planDaysProblem({ ...days, reassessment: '2026-12-28' }, true)).toBe(order);
    expect(planDaysProblem({ ...days, retention: '2026-12-29' }, true)).toBe(order);
    expect(planDaysProblem({ ...days, reassessment: '', retention: '2026-12-28' }, false)).toBe(order);
  });
});

it('reads a plan with its strategy, steps and expectation, leaving out what was not written (audit A31)', () => {
  const plan = { strategy: 'Make a table', why: 'It compares them.', steps: ['Cost per bag.', ' '], prediction: 'Beans may win.', changes: 0, conclusion: '' };
  expect(planText(plan)).toBe('Strategy chosen: Make a table\nIt compares them.\n1. Cost per bag.\nExpected answer: Beans may win.');
  expect(planText({ ...plan, strategy: '', why: 'A table.', steps: [], prediction: '' })).toBe('A table.');
});
