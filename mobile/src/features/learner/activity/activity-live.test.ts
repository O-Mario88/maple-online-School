/**
 * The activity page on the Go API's answer (Edwin's design of 24 Dec 2026). The page draws one shape, the sample's;
 * these check that a learner's activity as the API answers it becomes that shape, and that what the page saves is
 * what the API takes: the work in steps, with nothing the learner stored elsewhere wiped by it.
 */
import { type ActivityAttempt, type ActivityDetail, type LearnerActivity, secondHandInKey } from '@/features/learner/subjects/activity';

import { attemptBody, pageFits, secondPartBody, teacherHref, viewFromApi } from './activity-live';
import { emptyDraft, tabsOf, type WorkDraft } from './activity-page';

const BASE = 'http://api.test';

const criterion = (id: number, name: string, max_marks: number, second_part = false) => ({
  id,
  position: id,
  name,
  competency_id: null,
  competency: '',
  evidence: 'The calculations for each product',
  descriptors: { further_practice: 'With help', developing: 'For one product', demonstrating: `${name} is right for both products.` },
  max_marks,
  second_part,
});

const activity = (over: Partial<ActivityDetail> = {}): ActivityDetail => ({
  id: 31,
  kind: 'integration',
  construct: null,
  second_part: null,
  has_second_part: true,
  total_marks: 20,
  situation: {
    title: 'Business details',
    columns: [
      { label: 'Maize', picture: '/api/v1/site/assets/activity/maize.png' },
      { label: 'Beans', picture: '' },
    ],
    rows: [
      { label: 'Purchase price per bag', short: 'Buy per bag', cells: [{ amount: 80000, currency: 'UGX' }, { amount: 100000, currency: 'UGX' }] },
      { label: 'Maximum demand', short: 'Demand', cells: [{ text: '5 bags' }, { text: '3 bags' }] },
    ],
  },
  hero_picture: '/api/v1/site/assets/activity/hero-stall.png',
  follow_up_only: false,
  project: null,
  practical: null,
  title: 'Starting a School Business',
  framing: '',
  class_level_id: 11,
  class_name: 'S1',
  subject_id: 4,
  subject_name: 'Mathematics',
  term_id: null,
  term_name: '',
  scenario: 'Your school club has UGX 400,000 to invest in maize or beans.',
  supporting_info: '',
  tasks: ['Calculate the total expenditure for each option.', 'Recommend one option.'],
  expected_output: '',
  materials: '',
  minutes: 45,
  evidence_kinds: ['data_calculations'],
  teacher_notes: '',
  origin: 'maple',
  school_id: null,
  school_name: '',
  author_name: '',
  allow_revision: true,
  due_at: '2026-12-28T20:59:00Z',
  status: 'published',
  published_at: '2026-12-01T08:00:00Z',
  updated_at: '2026-12-01T08:00:00Z',
  outcomes_verified: true,
  topics: [{ id: 13, name: 'Business Arithmetic' }],
  outcomes: [
    { id: 1, description: 'Calculate total costs', topic: 13 },
    { id: 2, description: 'Compare percentage profit', topic: 13 },
  ],
  elements: [],
  rubric: { id: 1, title: '', objective: '', origin: 'maple_formative', moderation_status: 'not_moderated', criteria: [criterion(1, 'Understanding', 3), criterion(2, 'Calculations', 6)], score_grid: null, bases: [] },
  ...over,
});

const attempt = (over: Partial<ActivityAttempt> = {}): ActivityAttempt => ({
  id: 9,
  status: 'in_progress',
  revision: 4,
  verification: null,
  understanding: '',
  plan: '',
  response: '',
  evidence: {},
  self_assessment: {},
  reflection: '',
  submissions: 0,
  started_at: '2026-12-20T08:00:00Z',
  saved_at: '2026-12-20T08:05:00Z',
  submitted_at: null,
  assessment: null,
  handed_in: [],
  second_response: '',
  second_handed_in_at: null,
  work: null,
  second_answers: [],
  ...over,
});

const read = (over: Partial<LearnerActivity> = {}): LearnerActivity => ({ activity: activity(), attempt: null, guidance: null, teacher: null, squad: null, ...over });

const detail = {
  title: 'What if the cost changes?',
  intro: 'Transport for beans has increased.',
  heading: 'Revisit your decision',
  table_note: 'Prices in UGX before the change',
  change: { label: 'Transport per bag of beans', currency: 'UGX', from: 10000, to: 15000, picture: '/api/v1/site/assets/activity/beans.png' },
  questions: [
    { kind: 'text' as const, prompt: 'Which calculations will change?', placeholder: 'Explain what changes…', fields: [], options: [] },
    { kind: 'figures' as const, prompt: 'Recalculate the profit for beans.', placeholder: '', fields: [{ key: 'total_cost', label: 'Total cost (UGX)' }], options: [] },
    { kind: 'choice' as const, prompt: 'Would you keep your recommendation?', placeholder: 'Use your figures…', fields: [], options: ['Yes', 'No'] },
  ],
};

const work = {
  step: 'solve' as const,
  understand: { task: 'Choose maize or beans.', information: 'UGX 400,000 and whole bags.' },
  plan: { strategies: ['table' as const], why: 'Side by side.', steps: ['Cost per bag.'], prediction: 'Beans.' },
  solve: { answers: ['Maize 340,000; beans 330,000.', ''], changes: [{ not_working: 'Forgot transport.', strategy: 'parts' as const, why: 'One cost at a time.' }], checks: ['units' as const] },
  reflect: { sense: 'Yes.' },
};

describe('a learner’s activity from the API, as the page draws it', () => {
  it('draws the head, the situation, what is learnt and the marking guide', () => {
    const view = viewFromApi('class-49', read(), BASE);

    expect(view).toMatchObject({ ref: '31', subjectKey: 'class-49', subject: 'Mathematics', kind: 'Activity of Integration', level: 'Senior 1 Mathematics', title: 'Starting a School Business', topic: 'Business Arithmetic', minutes: 45, marks: 20, dueAt: '2026-12-28T20:59:00Z' });
    expect(view.art).toEqual({ uri: `${BASE}/api/v1/site/assets/activity/hero-stall.png` });
    expect(view.situation.text).toBe('Your school club has UGX 400,000 to invest in maize or beans.');
    expect(view.situation.table?.columns).toEqual([
      { label: 'Maize', picture: { uri: `${BASE}/api/v1/site/assets/activity/maize.png` } },
      { label: 'Beans', picture: null },
    ]);
    expect(view.situation.table?.rows[0]).toEqual({ label: 'Purchase price per bag', short: 'Buy per bag', cells: [{ amount: 80000, currency: 'UGX' }, { amount: 100000, currency: 'UGX' }] });
    expect(view.situation.table?.rows[1].cells).toEqual([{ text: '5 bags' }, { text: '3 bags' }]);
    expect(view.outcomes).toEqual(['Calculate total costs', 'Compare percentage profit']);
    expect(view.criteria[1]).toEqual({ name: 'Calculations', marks: 6, look: 'Calculations is right for both products.' });
  });

  it('keeps a first plan step and a box for every task, though the server stores neither when they are empty', () => {
    const stored = { ...work, plan: { ...work.plan, steps: [] }, solve: { ...work.solve, answers: ['Maize 340,000.'] } };
    const view = viewFromApi('class-49', read({ attempt: attempt({ work: stored }) }), BASE);

    expect(view.draft.plan.steps).toEqual(['']);
    expect(view.draft.solve.answers).toEqual(['Maize 340,000.', '']);
    expect(view.tasks).toHaveLength(2);
  });

  it('writes a level the way the design does and leaves other names alone', () => {
    expect(viewFromApi('class-1', read({ activity: activity({ class_name: 'P7' }) }), BASE).level).toBe('Primary 7 Mathematics');
    expect(viewFromApi('class-1', read({ activity: activity({ class_name: 'Grade 6' }) }), BASE).level).toBe('Grade 6 Mathematics');
  });

  it('starts a learner who has not begun on the first step with a box for each task', () => {
    const view = viewFromApi('class-49', read(), BASE);

    expect(view.status).toBe('not_started');
    expect(view.editable).toBe(true);
    expect(view.savedAt).toBeNull();
    expect(view.partOneIn).toBe(false);
    expect(view.draft).toEqual(emptyDraft(2));
    expect(view.steps.map((s) => s.label)).toEqual(['Understand', 'Plan', 'Solve', 'Reflect']);
    expect(view.files).toEqual([]);
  });

  it('gives back work saved in steps as the learner left it', () => {
    const view = viewFromApi('class-49', read({ attempt: attempt({ work }) }), BASE);

    expect(view.status).toBe('in_progress');
    expect(view.savedAt).toBe('2026-12-20T08:05:00Z');
    expect(view.draft.step).toBe('solve');
    expect(view.draft.understand).toEqual(work.understand);
    expect(view.draft.plan).toEqual(work.plan);
    expect(view.draft.solve).toEqual({ answers: ['Maize 340,000; beans 330,000.', ''], changes: [{ notWorking: 'Forgot transport.', strategy: 'parts', why: 'One cost at a time.' }], checks: ['units'] });
    expect(view.draft.reflect).toEqual({ sense: 'Yes.' });
  });

  it('carries work begun as plain text into the steps, so nothing the learner wrote is lost', () => {
    const view = viewFromApi('class-49', read({ attempt: attempt({ understanding: 'Pick one crop.', plan: 'Compare profits.', response: 'Beans.' }) }), BASE);

    expect(view.draft.step).toBe('understand');
    expect(view.draft.understand.task).toBe('Pick one crop.');
    expect(view.draft.plan.why).toBe('Compare profits.');
    expect(view.draft.solve.answers).toEqual(['Beans.', '']);
  });

  it('shows the teacher’s prompt on a step that is open while the learner works, never the one kept for after marking', () => {
    const steps = [
      { key: 'understand' as const, label: 'Understand', prompt: 'Say it in your own words.', availability: 'always' as const },
      { key: 'plan' as const, label: 'Plan', prompt: '', availability: 'always' as const },
      { key: 'solve' as const, label: 'Solve', prompt: 'Show every step.', availability: 'always' as const },
      { key: 'reflect' as const, label: 'Reflect', prompt: 'What would you change?', availability: 'after_return_or_assessment' as const },
    ];
    const guidance = { binding_version: 1, framework: 'maple', framework_version: 1, mode: 'guided' as const, steps, playbook_allowed: true, published_at: '2026-12-01T08:00:00Z' };

    const view = viewFromApi('class-49', read({ guidance }), BASE);

    expect(view.steps).toEqual([
      { key: 'understand', label: 'Understand', prompt: 'Say it in your own words.' },
      { key: 'plan', label: 'Plan', prompt: '' },
      { key: 'solve', label: 'Solve', prompt: 'Show every step.' },
      { key: 'reflect', label: 'Reflect', prompt: '' },
    ]);
  });

  it('locks the first part once it is handed in and keeps it open when it is returned', () => {
    const handedIn = viewFromApi('class-49', read({ attempt: attempt({ status: 'submitted', submissions: 1, work }) }), BASE);
    const returned = viewFromApi('class-49', read({ attempt: attempt({ status: 'returned', submissions: 1, work }) }), BASE);
    const closed = viewFromApi('class-49', read({ activity: activity({ status: 'archived' }), attempt: attempt({ work }) }), BASE);

    expect([handedIn.partOneIn, handedIn.editable]).toEqual([true, false]);
    expect([returned.partOneIn, returned.editable]).toEqual([true, true]);
    expect(closed.editable).toBe(false);
  });
});

describe('the second part', () => {
  it('is known about from the start and says nothing of what it asks until the first part is in', () => {
    const view = viewFromApi('class-49', read({ attempt: attempt({ work }) }), BASE);

    expect(view.hasPartTwo).toBe(true);
    expect(view.partTwo).toBeNull();
    expect(tabsOf(view).find((t) => t.key === 'part2')?.state).toBe('locked');
  });

  it('asks its questions beside the figure that changed, with the answers saved so far', () => {
    const second_answers: ActivityAttempt['second_answers'] = [{ text: 'Only beans.', figures: {}, choice: '' }, { text: '', figures: { total_cost: '345000' }, choice: '' }, { text: '', figures: {}, choice: '' }];
    const api = read({ activity: activity({ second_part: { prompt: 'Transport rose.', teacher_notes: '', detail } }), attempt: attempt({ status: 'submitted', submissions: 1, work, second_answers }) });

    const part = viewFromApi('class-49', api, BASE).partTwo;

    expect(part).toMatchObject({ title: 'What if the cost changes?', intro: 'Transport for beans has increased.', heading: 'Revisit your decision', tableNote: 'Prices in UGX before the change', handedIn: false });
    expect(part?.change).toEqual({ picture: { uri: `${BASE}/api/v1/site/assets/activity/beans.png` }, label: 'Transport per bag of beans', currency: 'UGX', from: 10000, to: 15000 });
    expect(part?.questions).toEqual([
      { kind: 'text', prompt: 'Which calculations will change?', placeholder: 'Explain what changes…' },
      { kind: 'figures', prompt: 'Recalculate the profit for beans.', fields: [{ key: 'total_cost', label: 'Total cost (UGX)' }] },
      { kind: 'choice', prompt: 'Would you keep your recommendation?', options: ['Yes', 'No'], placeholder: 'Use your figures…' },
    ]);
    expect(part?.answers).toEqual([{ text: 'Only beans.', figures: {}, choice: '' }, { text: '', figures: { total_cost: '345000' }, choice: '' }, { text: '', figures: {}, choice: '' }]);
    expect(tabsOf(viewFromApi('class-49', api, BASE)).find((t) => t.key === 'part2')?.state).toBe('open');
  });

  it('is one question in words when the teacher wrote only a prompt', () => {
    const api = read({ activity: activity({ second_part: { prompt: 'Transport of beans is now UGX 15,000. What changes?', teacher_notes: '', detail: null } }), attempt: attempt({ status: 'submitted', submissions: 1, second_response: 'Beans earn less.', second_handed_in_at: '2026-12-21T09:00:00Z' }) });

    const part = viewFromApi('class-49', api, BASE).partTwo;

    expect(part?.intro).toBe('Transport of beans is now UGX 15,000. What changes?');
    expect(part?.change).toBeNull();
    expect(part?.questions).toHaveLength(1);
    expect(part?.questions[0].kind).toBe('text');
    expect(part?.answers).toEqual([{ text: 'Beans earn less.' }]);
    expect(part?.handedIn).toBe(true);
  });

  it('sends an answer for every question, and words alone where there is only a prompt', () => {
    const asked = read({ activity: activity({ second_part: { prompt: 'Transport rose.', teacher_notes: '', detail } }), attempt: attempt({ submissions: 1 }) });
    const prompted = read({ activity: activity({ second_part: { prompt: 'What changes?', teacher_notes: '', detail: null } }), attempt: attempt({ submissions: 1 }) });

    expect(secondPartBody(asked, [{ text: 'Only beans.' }, { figures: { total_cost: '345000' } }])).toEqual({
      answers: [{ text: 'Only beans.', figures: {}, choice: '' }, { text: '', figures: { total_cost: '345000' }, choice: '' }, { text: '', figures: {}, choice: '' }],
    });
    expect(secondPartBody(prompted, [{ text: 'Beans earn less.' }])).toEqual({ response: 'Beans earn less.' });
  });

  it('hands in under one key however often the press is retried', () => {
    expect(secondHandInKey(read({ attempt: attempt() }))).toBe('hand-in-9-part-2');
    expect(secondHandInKey(read())).toBeNull();
  });
});

describe('what a save sends', () => {
  const draft: WorkDraft = {
    step: 'solve',
    understand: { task: 'Choose maize or beans.', information: '' },
    plan: { strategies: ['table'], why: '', steps: ['Cost per bag.', ''], prediction: '' },
    solve: { answers: ['Maize.', ''], changes: [{ notWorking: 'Forgot transport.', strategy: 'parts', why: 'One cost at a time.' }], checks: ['units'] },
    reflect: { sense: 'Yes.' },
  };

  it('sends the work in steps in the API’s words', () => {
    expect(attemptBody(read({ attempt: attempt() }), draft).work).toEqual({
      step: 'solve',
      understand: { task: 'Choose maize or beans.', information: '' },
      plan: { strategies: ['table'], why: '', steps: ['Cost per bag.', ''], prediction: '' },
      solve: { answers: ['Maize.', ''], changes: [{ not_working: 'Forgot transport.', strategy: 'parts', why: 'One cost at a time.' }], checks: ['units'] },
      reflect: { sense: 'Yes.' },
    });
  });

  it('sends back the evidence and self-assessment the learner already stored, so a step save wipes neither', () => {
    const stored = attempt({ evidence: { data_calculations: { text: '600 ÷ 40 = 15' } }, self_assessment: { '1': 'developing' } });

    const body = attemptBody(read({ attempt: stored }), draft);

    expect(body.evidence).toEqual({ data_calculations: { text: '600 ÷ 40 = 15' } });
    expect(body.self_assessment).toEqual({ '1': 'developing' });
    expect(body).not.toHaveProperty('response');
  });
});

describe('the people beside the work', () => {
  it('names the class’s teacher and writes to them on their public page when they have one', () => {
    const api = read({ teacher: { name: 'Mr Daniel Kato', photo: '/api/v1/media/abc/?exp=1&sig=2', page: 'daniel-kato' } });

    expect(viewFromApi('class-49', api, BASE).teacher).toEqual({ name: 'Mr Daniel Kato', role: 'Mathematics', face: { uri: `${BASE}/api/v1/media/abc/?exp=1&sig=2` } });
    expect(teacherHref(api)).toBe('/@daniel-kato');
  });

  it('offers no way to write to a teacher without a page, and no card without a teacher', () => {
    const api = read({ teacher: { name: 'Ms Nakato', photo: '', page: '' } });

    expect(viewFromApi('class-49', api, BASE).teacher).toEqual({ name: 'Ms Nakato', role: 'Mathematics', face: null });
    expect(teacherHref(api)).toBe('');
    expect(viewFromApi('class-49', read(), BASE).teacher).toBeNull();
  });

  it('shows the learner’s squad with its discussion closed until a teacher opens it', () => {
    const api = read({ squad: { slug: 's1-maths', name: 'Business Arithmetic', members: 5, faces: ['/api/v1/site/assets/course/face-1.png'] } });

    const view = viewFromApi('class-49', api, BASE);

    expect(view.squad).toEqual({ slug: 's1-maths', name: 'Business Arithmetic', members: 5, faces: [{ uri: `${BASE}/api/v1/site/assets/course/face-1.png` }], optional: false });
    expect(view.discussion?.closed).toBe('Your teacher has not opened this discussion yet.');
    expect(view.discussion?.messages).toEqual([]);
  });

  it('has no discussion without a squad', () => {
    const view = viewFromApi('class-49', read(), BASE);

    expect(view.squad).toBeNull();
    expect(view.discussion).toBeNull();
    expect(tabsOf(view).some((t) => t.key === 'discussion')).toBe(false);
  });
});

describe('which activities the page is for', () => {
  it('is for an Activity of Integration with tasks to answer', () => {
    expect(pageFits(activity())).toBe(true);
    expect(pageFits(activity({ tasks: [] }))).toBe(false);
    expect(pageFits(activity({ kind: 'practical' }))).toBe(false);
    expect(pageFits(activity({ kind: 'project' }))).toBe(false);
  });
});
