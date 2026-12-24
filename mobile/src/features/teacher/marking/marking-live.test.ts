/**
 * The marking workspace on real data: the Go API's answers in the shape the design draws, and what the page's
 * controls send back. The server says where each learner's work stands; the app never works it out.
 */
import { assessmentBody, correctionBody, lineRef, markingFits, queueOf, viewOf, workOf } from './marking-live';
import { activity, type ApiAttempt, type ApiRow, assessed, attempt, BASE, queue, row } from './marking-live.fixtures';

describe('the queue', () => {
  it('takes where each learner stands from the server, with the day the work came in and the marks that stand', () => {
    const rows = queueOf(
      queue([
        row({ learner: 1, name: 'Amina', status: 'awaiting', photo: '/api/v1/site/assets/a.jpg' }),
        row({ learner: 2, name: 'Joel', status: 'follow_up', score: 7, max: 9 }),
        row({ learner: 3, name: 'Ruth', status: 'not_handed_in', attempt_id: null, submissions: 0, submitted_at: null }),
        row({ learner: 4, name: 'Sam', status: 'missing', attempt_id: null, submissions: 0, submitted_at: null }),
        row({ learner: 5, name: 'Tom', status: 'resubmitted', submissions: 2 }),
        row({ learner: 6, name: 'Una', status: 'returned' }),
      ]),
      BASE,
    );

    expect(rows.map((r) => r.status)).toEqual(['awaiting', 'follow_up', 'not_handed_in', 'missing', 'resubmitted', 'returned']);
    expect(rows[0]).toEqual({ id: '1', name: 'Amina', face: { uri: 'http://api.test/api/v1/site/assets/a.jpg' }, status: 'awaiting', score: null, max: 9, submitted: '2026-12-24' });
    expect(rows[1]).toMatchObject({ score: 7, max: 9 });
    expect(rows[2]).toMatchObject({ face: null, submitted: null });
  });

  it('treats a standing it does not know as work waiting, never as marked', () => {
    expect(queueOf(queue([row({ status: 'something_new' as ApiRow['status'] })]), BASE)[0].status).toBe('awaiting');
  });
});

describe('which activities the workspace marks', () => {
  it('is an Activity of Integration whose every criterion carries marks', () => {
    expect(markingFits(activity)).toBe(true);
    expect(markingFits({ ...activity, kind: 'practical' })).toBe(false);
    expect(markingFits({ ...activity, total_marks: null })).toBe(false);
  });
});

describe('the head', () => {
  it('names the class, subject, topic and marks from the activity and the queue', () => {
    const view = viewOf(queue([row({})]), null, null, BASE);

    expect(view).toMatchObject({ id: '18', title: 'Starting a School Business', classLabel: 'S1 · Mathematics', subject: 'Mathematics', topic: 'Business Arithmetic', kind: 'Activity of Integration', marks: 9, mode: 'Individual' });
    expect(view.art).toEqual({ uri: 'http://api.test/api/v1/site/assets/activity/act-hero-stall.png' });
    expect(view.guide).toEqual([
      { name: 'Understanding', marks: 3, look: 'What Understanding looks for.', outcome: '' },
      { name: 'Calculations', marks: 6, look: 'What Calculations looks for.', outcome: 'Calculate profit and loss.' },
    ]);
    expect(view.open).toBeNull();
  });

  it('says how many classes where the learners are in more than one', () => {
    expect(viewOf(queue([row({}), row({ learner: 2, class_id: 50, class_name: 'Mathematics B' })]), null, null, BASE).classLabel).toBe('S1 · 2 classes');
  });
});

describe('a learner’s work', () => {
  const rows = queueOf(queue([row({})]), BASE);

  it('shows what was written at each step, and the working line by line under the task it answers', () => {
    const work = workOf(rows[0], attempt());

    expect(work.submission).toMatchObject({
      attempt: 1,
      understanding: { answer: 'Compare maize and beans.\n\nUGX 400,000; whole bags only.' },
      plan: { why: 'I’ll compare in a table.', prediction: 'Beans may win.', conclusion: '' },
      reflection: { answer: 'Yes, within budget.', assumptions: 'Every bag is sold.' },
      evidence: [],
    });
    expect(work.submission?.working.table).toBeNull();
    expect(work.submission?.working.lines).toEqual([
      { id: 'solve.0:0', heading: 'Task 1: Find the cost of each option.', label: 'Task 1, line 1', text: 'Maize: 85,000.', highlighted: false, mark: null, comments: [] },
      { id: 'solve.0:1', heading: '', label: 'Task 1, line 2', text: 'Beans: 110,000.', highlighted: true, mark: 'cross', comments: ['Add transport.'] },
      { id: 'solve.1:0', heading: 'Task 2: Recommend a business.', label: 'Task 2, line 1', text: 'Beans.', highlighted: false, mark: null, comments: [] },
    ]);
  });

  it('shows the second part question by question, with figures and the choice made', () => {
    expect(workOf(rows[0], attempt()).submission?.partTwo).toEqual({
      change: 'Transport for beans has increased.',
      answers: [
        { prompt: 'Which calculations will change?', answer: 'Only the beans.' },
        { prompt: 'Recalculate the profit.', answer: 'Profit (UGX): 45,000' },
        { prompt: 'Keep your recommendation?', answer: 'No. Maize now earns more.' },
      ],
    });
  });

  it('shows no second part until the learner has handed it in', () => {
    expect(workOf(rows[0], attempt({ second_handed_in_at: null })).submission?.partTwo).toBeNull();
  });

  it('reads work written without steps from its plain answers', () => {
    const work = workOf(rows[0], attempt({ work: null, working: [{ part: 'response', line: 0, task: null, text: 'plain', highlighted: false, mark: null, comments: [] }] } as Partial<ApiAttempt>));

    expect(work.submission).toMatchObject({ understanding: { answer: 'Compare maize and beans.' }, plan: { why: 'A table.' } });
    expect(work.submission?.working.lines[0]).toMatchObject({ id: 'response:0', heading: 'Answer', label: 'Answer, line 1' });
  });

  it('has no work to show for a learner who has handed nothing in', () => {
    const none = queueOf(queue([row({ status: 'not_handed_in', attempt_id: null, submissions: 0, submitted_at: null })]), BASE)[0];

    expect(workOf(none, null)).toMatchObject({ submission: null, assessment: null, followUps: [], history: [] });
  });

  it('opens work still to mark with no assessment, so nothing is pre-filled', () => {
    expect(workOf(rows[0], attempt()).assessment).toBeNull();
  });

  it('shows the assessment that stands: marks, level and outcome on each criterion, and its version', () => {
    const work = workOf(rows[0], assessed([3, 4]));

    expect(work.assessment).toEqual({
      version: 1,
      released: true,
      aiReviewed: false,
      criteria: [
        { name: 'Understanding', max: 3, marks: 3, suggested: null, level: 'demonstrating', outcome: '' },
        { name: 'Calculations', max: 6, marks: 4, suggested: null, level: 'developing', outcome: 'Calculate profit and loss.' },
      ],
      feedback: 'Divide by the full cost.',
      assessedBy: 'Mr Daniel Kato',
      observations: null,
    });
    expect(work.competencies).toEqual([{ outcome: 'Calculate profit and loss.', level: 'Developing' }]);
  });

  it('counts a correction as the next version', () => {
    const corrected = assessed([3, 5], {
      assessments: [
        { id: 1, outcome: 'returned', feedback: '', assessed_at: '', assessor_name: '', correction_reason: '', correction_kind: '', superseded: false, score: null, max: null },
        { id: 2, outcome: 'assessed', feedback: '', assessed_at: '', assessor_name: '', correction_reason: '', correction_kind: '', superseded: true, score: 7, max: 9 },
        { id: 3, outcome: 'assessed', feedback: '', assessed_at: '', assessor_name: '', correction_reason: 'Overlooked.', correction_kind: 'valid_alternative', superseded: false, score: 8, max: 9 },
      ],
    } as Partial<ApiAttempt>);

    expect(workOf(rows[0], corrected).assessment?.version).toBe(2);
  });

  it('lists the independent follow-up with the day it is due and where it stands', () => {
    const followUp = (status: string, more = {}) => ({ id: 9, purpose: 'transfer', activity: { id: 19, title: 'Stocking the school canteen', kind: 'integration' }, source: 'teacher', opens_at: '2026-12-26T08:00:00+03:00', due_at: '2026-12-30T23:59:00+03:00', status, completed_at: null, result: null, source_attempt_id: 36, attempt_id: null, cancelled_at: null, cancel_reason: '', ...more });
    const of = (status: string, more = {}) => workOf(rows[0], assessed([3, 4], { follow_ups: [followUp(status, more)] } as unknown as Partial<ApiAttempt>)).followUps[0];

    expect(of('scheduled')).toEqual({ id: '9', title: 'Stocking the school canteen', kind: 'Independent reassessment', due: '2026-12-30', status: 'scheduled' });
    expect(of('open').status).toBe('scheduled');
    expect(of('open', { attempt_id: 70 }).status).toBe('in_progress');
    expect(of('completed').status).toBe('submitted');
    expect(of('completed', { result: { assessed_at: '2026-12-31T10:00:00+03:00', outcomes: [] } }).status).toBe('assessed');
    expect(of('completed_late').status).toBe('submitted');
    expect(of('missed').status).toBe('overdue');
    expect(of('cancelled').status).toBe('cancelled');
  });
});

describe('what the controls send', () => {
  it('sends a mark and a level for every criterion in the rubric’s order', () => {
    expect(assessmentBody(attempt(), { marks: [3, 4], levels: ['demonstrating', 'developing'], feedback: 'Well argued.', outcome: 'assessed' })).toEqual({
      outcome: 'assessed',
      feedback: 'Well argued.',
      criteria: [
        { criterion_id: 53, level: 'demonstrating', marks: 3, comment: '' },
        { criterion_id: 55, level: 'developing', marks: 4, comment: '' },
      ],
    });
  });

  it('returns work with its feedback and the level on each criterion, and no marks', () => {
    expect(assessmentBody(attempt(), { marks: [2, 0], levels: ['developing', 'further_practice'], feedback: 'Show the cost.', outcome: 'returned' })).toEqual({
      outcome: 'returned',
      feedback: 'Show the cost.',
      criteria: [
        { criterion_id: 53, level: 'developing', marks: null, comment: '' },
        { criterion_id: 55, level: 'further_practice', marks: null, comment: '' },
      ],
    });
  });

  it('sends a correction with its kind and explanation, keeping the feedback and each criterion’s comment', () => {
    expect(correctionBody(assessed([3, 4]), { reason: 'Valid alternative solution overlooked', explanation: 'The method was valid.', marks: [3, 5], levels: ['demonstrating', 'demonstrating'] })).toEqual({
      kind: 'valid_alternative',
      reason: 'The method was valid.',
      feedback: 'Divide by the full cost.',
      criteria: [
        { criterion_id: 53, level: 'demonstrating', marks: 3, comment: 'All the limits.' },
        { criterion_id: 55, level: 'demonstrating', marks: 5, comment: '' },
      ],
    });
  });

  it('names a line of working as the server does', () => {
    expect(lineRef('solve.3:12')).toEqual({ part: 'solve.3', line: 12 });
    expect(lineRef('response:0')).toEqual({ part: 'response', line: 0 });
    expect(lineRef('nonsense')).toBeNull();
  });
});
