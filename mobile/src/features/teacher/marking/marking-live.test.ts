/**
 * The marking workspace on real data: the Go API's answers in the shape the design draws, and what the page's
 * controls send back. The server says where each learner's work stands; the app never works it out.
 */
import { assessmentBody, correctionBody, decisionCode, improvementFollowUp, independenceOf, lineRef, markingFits, planBody, planRef, queueOf, sessionSquad, viewOf, workOf } from './marking-live';
import { activity, type ApiAttempt, type ApiRow, assessed, attempt, BASE, BOOK, comparison, criterion, followUp, independence, outcomeMeasures, plan, planView, queue, row, TASK } from './marking-live.fixtures';
import { type FollowUpInput, recommendationOf } from './marking-page';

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

  it('names the stream where every learner is in the one stream, as the design names the class', () => {
    const east = [row({ stream: 'Senior 1 East' }), row({ learner: 2, stream: 'Senior 1 East' })];

    expect(viewOf(queue(east), null, null, BASE).classLabel).toBe('Senior 1 East');
    // Two streams, or a learner in none, and the class is named as before.
    expect(viewOf(queue([east[0], row({ learner: 2, stream: 'Senior 1 West' })]), null, null, BASE).classLabel).toBe('S1 · Mathematics');
    expect(viewOf(queue([east[0], row({ learner: 2 })]), null, null, BASE).classLabel).toBe('S1 · Mathematics');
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
      plan: { strategy: 'Make a table', why: 'I’ll compare in a table.', steps: ['Cost per bag.'], prediction: 'Beans may win.', conclusion: '' },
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

  it('lists the files handed in, each with the box it was put with', () => {
    const file = { id: 5, place: 'task:2', name: 'page.jpg', content_type: 'image/jpeg', size_bytes: 348_160, added_at: '2026-12-24T17:00:00Z', path: '/api/v1/activities/attempts/9/files/5/' };
    const files = [file, { ...file, id: 6, place: 'part2:1', name: 'again.pdf', content_type: 'application/pdf' }, { ...file, id: 7, place: 'information' }];
    expect(workOf(rows[0], attempt({ files })).submission?.evidence).toEqual([
      { id: '5', kind: 'image', title: 'page.jpg', meta: 'Task 2 · 340 KB', path: file.path },
      { id: '6', kind: 'doc', title: 'again.pdf', meta: 'Part 2, question 1 · 340 KB', path: file.path },
      { id: '7', kind: 'image', title: 'page.jpg', meta: 'What information matters · 340 KB', path: file.path },
    ]);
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
      affected: expect.any(Array),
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

  it('lists the independent follow-up with the day it opens and where it stands', () => {
    const followUp = (status: string, more = {}) => ({ id: 9, purpose: 'transfer', activity: { id: 19, title: 'Stocking the school canteen', kind: 'integration' }, source: 'teacher', opens_at: '2026-12-26T08:00:00+03:00', due_at: '2026-12-30T23:59:00+03:00', status, completed_at: null, result: null, source_attempt_id: 36, attempt_id: null, cancelled_at: null, cancel_reason: '', ...more });
    const of = (status: string, more = {}) => workOf(rows[0], assessed([3, 4], { follow_ups: [followUp(status, more)] } as unknown as Partial<ApiAttempt>)).followUps[0];

    expect(of('scheduled')).toEqual({ id: '9', title: 'Stocking the school canteen', kind: 'Independent reassessment', due: '2026-12-26', status: 'scheduled' });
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
      suggestion: null,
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
      suggestion: null,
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

describe('the follow-up plan', () => {
  const rows = queueOf(queue([row({ status: 'assessed', score: 7 })]), BASE);
  const work = (more: Record<string, unknown> = {}) => assessed([3, 4], more as Partial<ApiAttempt>);

  it('has no plan to draw until the server has said what fits the gap', () => {
    expect(workOf(rows[0], work()).plan).toBeNull();
    expect(workOf(rows[0], work(), null).plan).toBeNull();
  });

  it('shows the gap from the assessment that stands and offers what fits it, with nothing chosen for the teacher', () => {
    const drawn = workOf(rows[0], work(), planView()).plan;

    expect(drawn?.gap).toEqual({ subtopic: 'Calculate profit and loss.', competency: 'Developing', difficulty: '–', intervention: '' });
    expect(drawn?.resources).toEqual([
      { id: BOOK, title: 'Business Arithmetic, pages 42–47', kind: 'Book or textbook', minutes: 15, why: 'Explains expenditure.' },
      { id: 'exercise:7', title: 'Profit and Loss Exercise', kind: 'Exercise', minutes: 15, why: 'On Business Arithmetic.' },
      { id: 'squad:5', title: 'Business Arithmetic 5', kind: 'Study Squad', minutes: 15, why: 'The class’s squad for Mathematics.' },
      { id: TASK, title: 'Stocking the school canteen', kind: 'Independent reassessment', minutes: 0, why: 'An unseen task on the same outcome.' },
    ]);
    expect(drawn?.kept).toEqual({ intervention: '', kinds: [], priority: 'Normal', resources: [], start: '', deadline: '', reassessment: '', retention: '', compulsory: true, criteria: [], toLearner: '', toParent: '', notify: ['learner', 'calendar', 'plan', 'queue'] });
  });

  it('recommends from the marks given and what fits the gap, one of each kind, claiming no difficulty nobody named', () => {
    const open = workOf(rows[0], work(), planView());

    expect(recommendationOf(open.plan, open.assessment, open.followUps)).toEqual({
      gap: 'Calculate profit and loss.',
      level: 'Developing',
      difficulty: '',
      lost: 'Calculations (4/6)',
      intervention: '',
      resources: (open.plan?.resources ?? []).slice(0, 3),
    });
    expect(recommendationOf(null, open.assessment, [])).toBeNull();
    expect(recommendationOf(open.plan, null, [])).toBeNull();
  });

  it('does not recommend again what is already set or done, and does once it was called off', () => {
    const open = workOf(rows[0], work(), planView());
    const set = (status: 'completed' | 'scheduled' | 'cancelled', resource: string) => ({ id: `plan:${resource}`, title: '', kind: '', due: '2026-12-26', status, resource });
    const ids = (followUps: Parameters<typeof recommendationOf>[2]) => recommendationOf(open.plan, open.assessment, followUps)?.resources.map((r) => r.id);

    expect(ids([set('completed', BOOK), set('scheduled', 'exercise:7')])).toEqual(['squad:5', TASK]);
    expect(ids([set('cancelled', BOOK)])).toEqual([BOOK, 'exercise:7', 'squad:5']);
  });

  it('recommends nothing for work with full marks and every level reached', () => {
    const open = workOf(rows[0], work(), planView());
    const full = open.assessment && { ...open.assessment, criteria: open.assessment.criteria.map((c) => ({ ...c, marks: c.max, level: 'demonstrating' as const })) };

    expect(recommendationOf(open.plan, full, [])).toBeNull();
  });

  it('names the topic where no outcome was assessed lowest', () => {
    const view = planView();
    const shown = view.gap.outcome && { ...view.gap.outcome, level: 'demonstrating' as const };
    expect(workOf(rows[0], work(), { ...view, gap: { ...view.gap, outcome: shown } }).plan?.gap).toMatchObject({ subtopic: 'Business Arithmetic', competency: '–' });
    expect(workOf(rows[0], work(), { ...view, gap: { ...view.gap, outcome: null } }).plan?.gap).toMatchObject({ subtopic: 'Business Arithmetic', competency: '–' });
  });

  it('opens on the draft the server keeps, in the page’s own words for kinds, priority and notices', () => {
    const drawn = workOf(rows[0], work(), planView({ plan: plan() })).plan;

    expect(drawn?.gap).toEqual({ subtopic: 'Percentage profit', competency: 'Developing', difficulty: 'Divides by sales, not by cost.', intervention: 'Targeted revision and independent practice' });
    expect(drawn?.kept).toEqual({
      intervention: 'Targeted revision and independent practice',
      kinds: ['Book or textbook', 'Independent reassessment'],
      priority: 'High',
      resources: [BOOK, TASK],
      start: '2026-12-26',
      deadline: '2026-12-29',
      reassessment: '2026-12-30',
      retention: '',
      compulsory: false,
      criteria: ['Use the cost as the denominator.'],
      toLearner: 'Read pages 42 to 47, then try the task.',
      toParent: 'Ask how transport changes profit.',
      notify: ['learner', 'plan', 'parent'],
    });
  });

  it('starts a new plan clean where the plan that stands is already scheduled', () => {
    const drawn = workOf(rows[0], work(), planView({ plan: plan({ status: 'scheduled' }) })).plan;
    expect(drawn?.kept?.resources).toEqual([]);
    expect(drawn?.gap.intervention).toBe('');
  });

  const input: FollowUpInput = {
    intervention: 'Targeted revision',
    kinds: ['Book or textbook', 'Independent reassessment', 'Real-life challenge'],
    priority: 'High',
    resources: [BOOK, TASK],
    start: '2026-12-26',
    deadline: '2026-12-29',
    reassessment: '2026-12-30',
    retention: '',
    compulsory: true,
    criteria: ['Use the cost as the denominator.'],
    toLearner: 'Read pages 42 to 47.',
    toParent: '',
    notify: ['learner', 'calendar', 'squad'],
  };

  it('names the squad a session is for: one the plan sets, else the learner’s own, and none unless it is asked for', () => {
    const own = { ...planView().candidates[0], ref: 'squad:7', kind: 'squad' as const };
    const view = { ...planView(), candidates: [own] };
    expect(sessionSquad(input, view)).toBe('7');
    expect(sessionSquad({ ...input, resources: [BOOK, 'squad:9'] }, view)).toBe('9');
    expect(sessionSquad(input, { ...view, candidates: [] })).toBeNull();
    expect(sessionSquad({ ...input, notify: ['learner'] }, view)).toBeNull();
  });

  it('sends the plan as the server names its parts, with the gap’s outcome as the subtopic', () => {
    expect(planBody(input, planView())).toEqual({
      subtopic: 'Calculate profit and loss.',
      difficulty: '',
      intervention: 'Targeted revision',
      kinds: ['book', 'independent_reassessment', 'real_life_challenge'],
      priority: 'high',
      compulsory: true,
      resources: [BOOK, TASK],
      starts_on: '2026-12-26',
      due_on: '2026-12-29',
      reassess_on: '2026-12-30',
      retention_on: null,
      success_criteria: ['Use the cost as the denominator.'],
      learner_message: 'Read pages 42 to 47.',
      parent_guidance: '',
      notices: ['notify_learner', 'learner_calendar', 'squad_session'],
    });
  });

  it('keeps the draft’s subtopic and difficulty, and sends a day that was left empty as none', () => {
    const body = planBody({ ...input, start: '', reassessment: '', resources: [BOOK] }, planView({ plan: plan() }));
    expect(body).toMatchObject({ subtopic: 'Percentage profit', difficulty: 'Divides by sales, not by cost.', starts_on: null, reassess_on: null, resources: [BOOK] });
  });

  it('lists a scheduled plan’s items on the Follow-up card by day, then any follow-up scheduled on its own', () => {
    const scheduled = plan({
      status: 'scheduled',
      items: [
        { ref: TASK, kind: 'task', title: 'Stocking the school canteen', on: '2026-12-30', status: 'scheduled', minutes: null },
        { ref: BOOK, kind: 'book', title: 'Business Arithmetic, pages 42–47', on: '2026-12-29', status: 'in_progress', minutes: 15 },
        { ref: 'retention', kind: 'retention', title: 'Retention review', on: '2027-01-13', status: 'upcoming', minutes: null },
      ],
    });
    const drawn = workOf(rows[0], work({ follow_up_plan: scheduled, follow_ups: [followUp(9, 'scheduled', { planned: true }), followUp(4, 'cancelled', { activity: { id: 20, title: 'Selling at the market', kind: 'integration' } })] })).followUps;

    expect(drawn).toEqual([
      { id: `plan:${BOOK}`, title: 'Business Arithmetic, pages 42–47', kind: 'Book or textbook', due: '2026-12-29', status: 'in_progress', resource: BOOK },
      { id: `plan:${TASK}`, title: 'Stocking the school canteen', kind: 'Independent reassessment', due: '2026-12-30', status: 'scheduled', resource: TASK },
      { id: 'plan:retention', title: 'Retention review', kind: 'Retention assessment', due: '2027-01-13', status: 'upcoming', resource: 'retention' },
      { id: '4', title: 'Selling at the market', kind: 'Independent reassessment', due: '2026-12-30', status: 'cancelled' },
    ]);
    expect(planRef(drawn[0].id)).toBe(BOOK);
    expect(planRef('4')).toBeNull();
  });

  it('still lists a second check an earlier plan left waiting, so it can be moved or cancelled', () => {
    const newer = plan({ status: 'scheduled', items: [{ ref: BOOK, kind: 'book', title: 'Business Arithmetic, pages 42–47', on: '2026-12-29', status: 'scheduled', minutes: 15 }] });
    const waiting = followUp(12, 'scheduled', { planned: true, purpose: 'retention', activity: { id: 31, title: 'Selling eggs', kind: 'integration' } });
    const done = followUp(11, 'completed', { planned: true });
    const drawn = workOf(rows[0], work({ follow_up_plan: newer, follow_ups: [waiting, done] })).followUps;
    expect(drawn.map((f) => [f.id, f.title])).toEqual([[`plan:${BOOK}`, 'Business Arithmetic, pages 42–47'], ['12', 'Selling eggs']]);
  });

  it('lists nothing of a draft, which has reached nobody', () => {
    expect(workOf(rows[0], work({ follow_up_plan: plan() })).followUps).toEqual([]);
  });
});

describe('the work’s history', () => {
  const rows = queueOf(queue([row({ status: 'assessed', score: 7 })]), BASE);

  it('says what happened in the design’s words, oldest first, with who did it and the marks an assessment gave', () => {
    const event = (kind: string, at: string, by: string, more: Record<string, unknown> = {}) => ({ at, kind, by, title: '', score: null, max: null, ...more });
    const history = [
      event('submitted', '2026-12-24T17:10:52+03:00', 'Ronald Ochieng'),
      event('second_part', '2026-12-24T18:00:00+03:00', 'Ronald Ochieng'),
      event('returned', '2026-12-24T19:00:00+03:00', 'Mr Daniel Kato'),
      event('resubmitted', '2026-12-24T20:00:00+03:00', 'Ronald Ochieng'),
      event('assessed', '2026-12-25T10:00:00+03:00', 'Mr Daniel Kato', { score: 16, max: 20 }),
      event('corrected', '2026-12-25T11:00:00+03:00', 'Mr Daniel Kato', { score: 18, max: 20, title: 'A valid method was overlooked.' }),
      event('plan_scheduled', '2026-12-26T09:00:00+03:00', 'Mr Daniel Kato'),
      event('study_done', '2026-12-27T16:00:00+03:00', 'Ronald Ochieng', { title: 'Profit and Loss Exercise' }),
      event('study_cancelled', '2026-12-27T17:00:00+03:00', 'Mr Daniel Kato', { title: 'Business Arithmetic 5' }),
      event('follow_up_completed', '2026-12-30T12:00:00+03:00', 'Ronald Ochieng', { title: 'Stocking the school canteen' }),
      event('follow_up_assessed', '2026-12-30T15:00:00+03:00', 'Mr Daniel Kato', { title: 'Stocking the school canteen' }),
      event('plan_cancelled', '2026-12-31T09:00:00+03:00', 'Mr Daniel Kato', { title: 'Competency already demonstrated' }),
      event('follow_up_scheduled', '2027-01-02T09:00:00+03:00', 'Mr Daniel Kato', { title: 'Selling at the market' }),
      event('follow_up_cancelled', '2027-01-03T09:00:00+03:00', 'Mr Daniel Kato', { title: 'Selling at the market' }),
      event('something_new', '2027-01-04T09:00:00+03:00', 'Maple'),
    ];

    expect(workOf(rows[0], assessed([3, 4], { history } as unknown as Partial<ApiAttempt>)).history).toEqual([
      { date: '2026-12-24', event: 'Assignment submitted', by: 'Ronald Ochieng' },
      { date: '2026-12-24', event: 'Part 2 submitted', by: 'Ronald Ochieng' },
      { date: '2026-12-24', event: 'Returned for improvement', by: 'Mr Daniel Kato' },
      { date: '2026-12-24', event: 'Assignment resubmitted', by: 'Ronald Ochieng' },
      { date: '2026-12-25', event: 'Assessment confirmed — 16/20', by: 'Mr Daniel Kato' },
      { date: '2026-12-25', event: 'Assessment corrected — 18/20', by: 'Mr Daniel Kato' },
      { date: '2026-12-26', event: 'Follow-up assigned', by: 'Mr Daniel Kato' },
      { date: '2026-12-27', event: 'Profit and Loss Exercise completed', by: 'Ronald Ochieng' },
      { date: '2026-12-27', event: 'Business Arithmetic 5 cancelled', by: 'Mr Daniel Kato' },
      { date: '2026-12-30', event: 'Independent reassessment completed', by: 'Ronald Ochieng' },
      { date: '2026-12-30', event: 'Reassessment marked', by: 'Mr Daniel Kato' },
      { date: '2026-12-31', event: 'Follow-up plan cancelled', by: 'Mr Daniel Kato' },
      { date: '2027-01-02', event: 'Independent reassessment scheduled', by: 'Mr Daniel Kato' },
      { date: '2027-01-03', event: 'Independent reassessment cancelled', by: 'Mr Daniel Kato' },
    ]);
  });
});

describe('learning independence', () => {
  // Both criteria assess an outcome; the fixture's assessment has the second (55) at the lower level.
  const twoOutcomes = { ...activity, rubric: { criteria: [criterion(53, 'Understanding', 3, 'Describe profit.'), criterion(55, 'Calculations', 6, 'Calculate profit and loss.')] } } as ApiAttempt['activity'];
  const work = assessed([3, 4], { activity: twoOutcomes } as Partial<ApiAttempt>);
  const first = outcomeMeasures(53, 'Describe profit.', { own: [5, 5], transfer: [4, 4], recovery: [1, 1], retention: [2, 2] });
  const gap = outcomeMeasures(55, 'Calculate profit and loss.', { own: [3, 5], transfer: [2, 4], recovery: [2, 3] });

  it('shows the measures of the outcome the work was assessed lowest on, each as a count on its own', () => {
    const seen = independenceOf(independence([first, gap]), work);

    expect(seen?.outcome).toBe('Calculate profit and loss.');
    expect(seen?.measures).toEqual([
      { label: 'Independent tasks', short: 'Independent problem-solving', done: 3, of: 5, unit: 'tasks', onCard: true },
      { label: 'Self-correction', short: 'Self-correction', done: 2, of: 3, unit: 'opportunities', onCard: true },
      { label: 'New situations', short: 'Application to unfamiliar situations', done: 2, of: 4, unit: 'tasks', onCard: true },
    ]);
    expect(seen?.retention).toBe('Pending');
    expect(seen?.none).toBe('No evidence yet');
  });

  it('gives no level, because nothing records one and the measures are not added into one', () => {
    expect(independenceOf(independence([first, gap]), work)?.level).toBe('');
  });

  it('says a retention that was checked as its count', () => {
    expect(independenceOf(independence([first]), work)?.retention).toBe('2 of 2 checks');
  });

  it('reads the first outcome for work not yet assessed', () => {
    expect(independenceOf(independence([first, gap]), attempt({ activity: twoOutcomes } as Partial<ApiAttempt>))?.outcome).toBe('Describe profit.');
  });

  it('awaits analysis where nothing has been worked out for the outcome yet', () => {
    const seen = independenceOf(independence([outcomeMeasures(55, 'Calculate profit and loss.', null)]), work);

    expect(seen?.none).toBe('Awaiting analysis');
    expect(seen?.measures.map((m) => m.of)).toEqual([0, 0, 0]);
    expect(seen?.retention).toBe('Pending');
  });

  it('says the evidence for each dimension it can read from a measure, and that the rest are not yet assessed', () => {
    const evidence = Object.fromEntries((independenceOf(independence([first, gap]), work)?.dimensions ?? []).map((d) => [d.name, d.evidence]));

    expect(evidence).toEqual({
      'Task comprehension': 'Not yet assessed',
      'Strategy selection': 'Not yet assessed',
      Execution: 'Shown in 3 of 5 tasks',
      'Error detection': 'Not yet assessed',
      'Self-correction': 'Shown in 2 of 3 opportunities',
      Adaptability: 'Not yet assessed',
      'Knowledge transfer': 'Shown in 2 of 4 tasks',
      Retention: 'Awaiting assessment',
    });
  });

  it('lists the work the measures rest on with the support recorded and the result, and names the latest support', () => {
    const rows = [
      { attempt_id: 30, title: 'Introduction to profit', support: 'guided' as const, follow_up: false, status: 'assessed' as const, handed_in_on: '2026-12-01', percent: 90 },
      { attempt_id: 36, title: 'Starting a School Business', support: 'unknown' as const, follow_up: false, status: 'assessed' as const, handed_in_on: '2026-12-09', percent: 80 },
      { attempt_id: 41, title: 'Selling at the market', support: 'exam' as const, follow_up: false, status: 'submitted' as const, handed_in_on: '2026-12-12', percent: null },
      { attempt_id: null, title: 'Stocking the school canteen', support: 'independent' as const, follow_up: true, status: 'scheduled' as const, handed_in_on: null, percent: null },
    ];
    const seen = independenceOf(independence([gap], rows), work);

    expect(seen?.history).toEqual([
      { activity: 'Introduction to profit', support: 'Guided', result: '90%' },
      { activity: 'Starting a School Business', support: 'Unknown', result: '80%' },
      { activity: 'Selling at the market', support: 'Exam conditions', result: '' },
      { activity: 'Stocking the school canteen', support: 'Scheduled', result: '' },
    ]);
    expect(seen?.latestSupport).toBe('Exam conditions');
    expect(independenceOf(independence([gap]), work)?.latestSupport).toBe('–');
  });

  it('is nothing where the work assesses no outcome or nothing was read', () => {
    expect(independenceOf(independence([]), work)).toBeNull();
    expect(independenceOf(null, work)).toBeNull();
  });

  it('is on the open learner’s work once it is read', () => {
    expect(workOf(row({}) as never, work, null, independence([first, gap])).independence?.outcome).toBe('Calculate profit and loss.');
    expect(workOf(row({}) as never, work).independence).toBeNull();
  });
});

describe('the improvement results', () => {
  const compared = comparison([16, 20, 80, 'guided'], [19, 20, 95, 'exam'], [['Calculations', 67, 83], ['Reflection', 50, 100]]);
  const withFollowUp = (more: Record<string, unknown>) => assessed([3, 4], { follow_ups: [followUp(6, 'completed', more)] } as unknown as Partial<ApiAttempt>);

  it('sets the follow-up beside the first work, for each criterion both name and overall', () => {
    const seen = workOf(row({}) as never, withFollowUp({ comparison: compared })).improvement;

    expect(seen?.rows).toEqual([
      { name: 'Calculations', original: 67, followUp: 83 },
      { name: 'Reflection', original: 50, followUp: 100 },
    ]);
    expect(seen?.overall).toEqual({ original: 80, followUp: 95 });
  });

  it('says the support each was done with where it differed, and writes no summary of its own', () => {
    const seen = workOf(row({}) as never, withFollowUp({ comparison: compared })).improvement;

    expect(seen?.summary).toBe('');
    expect(seen?.conditions).toBe('The support differed: the first work was done with guidance, the follow-up under exam conditions. Read the change with that in mind.');
  });

  it('says so where the support was alike, and where it was not recorded', () => {
    const alike = workOf(row({}) as never, withFollowUp({ comparison: comparison([8, 10, 80, 'independent'], [9, 10, 90, 'independent']) })).improvement;
    const unknown = workOf(row({}) as never, withFollowUp({ comparison: comparison([8, 10, 80, 'unknown'], [9, 10, 90, 'independent']) })).improvement;

    expect(alike?.conditions).toBe('Both were done independently.');
    expect(unknown?.conditions).toBe('The support differed: the first work was done with support that was not recorded, the follow-up independently. Read the change with that in mind.');
  });

  it('is nothing until a follow-up is assessed with marks on both sides', () => {
    expect(workOf(row({}) as never, withFollowUp({})).improvement).toBeNull();
    expect(workOf(row({}) as never, assessed([3, 4])).improvement).toBeNull();
  });

  it('reads the newest follow-up that was compared, and never a cancelled one', () => {
    const work = assessed([3, 4], {
      follow_ups: [followUp(6, 'cancelled', { comparison: compared }), followUp(7, 'completed', { comparison: comparison([8, 10, 80, 'exam'], [9, 10, 90, 'exam']) })],
    } as unknown as Partial<ApiAttempt>);

    expect(improvementFollowUp(work)?.id).toBe(7);
    expect(workOf(row({}) as never, work).improvement?.overall).toEqual({ original: 80, followUp: 90 });
  });

  it('shows the decision the teacher recorded, in the design’s words, and sends a decision by its code', () => {
    expect(workOf(row({}) as never, withFollowUp({ comparison: compared, decision: 'schedule_retention', decided_at: '2026-12-31T10:00:00+03:00' })).decision).toBe('Schedule retention assessment');
    expect(workOf(row({}) as never, withFollowUp({ comparison: compared })).decision).toBe('');
    expect(decisionCode('Confirm proficiency')).toBe('confirm_proficiency');
    expect(decisionCode('Request further evidence')).toBe('request_evidence');
    expect(() => decisionCode('Promote')).toThrow();
  });

  it('tells the decision in the history', () => {
    const work = assessed([3, 4], { history: [{ at: '2026-12-31T10:00:00+03:00', kind: 'follow_up_decided', by: 'Mr Daniel Kato', title: 'continue_intervention', score: null, max: null }] } as unknown as Partial<ApiAttempt>);

    expect(workOf(row({}) as never, work).history).toEqual([{ date: '2026-12-31', event: 'Decision: Continue intervention', by: 'Mr Daniel Kato' }]);
  });
});

describe('what a correction recalculates', () => {
  it('names only the records that read an activity’s assessment today', () => {
    expect(workOf(row({}) as never, assessed([3, 4])).assessment?.affected).toEqual([
      'Competency evidence',
      'Python learning analytics',
      'Existing follow-up activities',
      'Learner progress report',
      'Parent progress report',
    ]);
  });
});
