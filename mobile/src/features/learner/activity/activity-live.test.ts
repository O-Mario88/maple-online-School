/**
 * The activity page on the Go API's answer (Edwin's design of 24 Dec 2026). The page draws one shape, the sample's;
 * these check that a learner's activity as the API answers it becomes that shape, and that what the page saves is
 * what the API takes: the work in steps, with nothing the learner stored elsewhere wiped by it.
 */
import { type ActivityAttempt, type ActivityDetail, type LearnerActivity, secondHandInKey } from '@/features/learner/subjects/activity';

import { attemptBody, type ApiFollowUp, pageFits, pageFor, secondPartBody, teacherHref, viewFromApi } from './activity-live';
import { emptyDraft, tabsOf, type WorkDraft } from './activity-page';

const BASE = 'http://api.test';
const NOW = new Date('2026-12-24T09:00:00Z');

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
  part: '' as const,
  aspect: '' as const,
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
  learning_goals: [],
  discussion: 'after_hand_in',
  guidance_draft: null, settings: null, teacher_guide: null, form: null, format: '', follow_up_rule: null, reading: null, video: null, task_details: [],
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
  files: [],
  ...over,
});

type Guidance = NonNullable<LearnerActivity['guidance']>;
/** Guidance as the API answers it: written plainly unless the test says otherwise. */
const guide = (steps: readonly (Pick<Guidance['steps'][number], 'key' | 'label' | 'availability'> & { prompts: string[]; required?: boolean })[], over: Partial<Guidance> = {}): Guidance => ({
  binding_version: 1,
  framework: 'maple-think',
  framework_version: 1,
  mode: 'guided',
  steps: steps.map((s) => ({ required: false, photos: false, ...s, prompt: s.prompts.join(' ') })),
  playbook_allowed: false,
  published_at: '2026-12-01T08:00:00Z',
  strategies: ['table', 'own'],
  explain_strategy: false,
  checks: ['answered'],
  task_prompts: [],
  after_marking: '',
  ...over,
});

const read = (over: Partial<LearnerActivity> = {}): LearnerActivity => ({ activity: activity(), attempt: null, guidance: null, teacher: null, squad: null, follow_up_plan: null, ...over });

const detail = {
  challenge: 'condition' as const, minutes: 10, show_percent: true, squad_before: false,
  title: 'What if the cost changes?',
  intro: 'Transport for beans has increased.',
  heading: 'Revisit your decision',
  table_note: 'Prices in UGX before the change',
  change: { label: 'Transport per bag of beans', currency: 'UGX', from: 10000, to: 15000, picture: '/api/v1/site/assets/activity/beans.png', per: '' },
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

  it('says what is learnt in the teacher’s own lines, and in the outcomes the activity assesses where the teacher wrote none', () => {
    const own = viewFromApi('class-49', read({ activity: activity({ learning_goals: ['Calculate total costs', 'Justify a business decision'] }) }), BASE);

    expect(own.outcomes).toEqual(['Calculate total costs', 'Justify a business decision']);
    expect(viewFromApi('class-49', read(), BASE).outcomes).toEqual(['Calculate total costs', 'Compare percentage profit']);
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

  it('lists each file with its box, and opens the boxes the teacher allows notebook photos on', () => {
    const file = { id: 5, place: 'task:1', name: 'page.jpg', content_type: 'image/jpeg', size_bytes: 900, added_at: '2026-12-25T06:00:00Z', path: '/files/5/' };
    const view = viewFromApi('class-49', read({ attempt: attempt({ files: [file] }) }), BASE);
    expect(view.files).toEqual([{ id: 5, where: 'task:1', name: 'page.jpg', path: '/files/5/' }]);
    expect(view.support.files).toEqual(['information', 'answers']);

    const steps = guide([{ key: 'understand', label: 'Understand', availability: 'always', prompts: [] }, { key: 'solve', label: 'Solve', availability: 'always', prompts: [] }]);
    const open = { ...steps, steps: steps.steps.map((s) => ({ ...s, photos: s.key === 'solve' })) };
    expect(viewFromApi('class-49', read({ guidance: steps }), BASE).support.files).toEqual([]);
    expect(viewFromApi('class-49', read({ guidance: open }), BASE).support.files).toEqual(['answers']);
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
      { key: 'understand' as const, label: 'Understand', prompts: ['Say it in your own words.'], availability: 'always' as const },
      { key: 'plan' as const, label: 'Plan', prompts: [], availability: 'always' as const },
      { key: 'solve' as const, label: 'Solve', prompts: ['Show every step.'], availability: 'always' as const },
      { key: 'reflect' as const, label: 'Reflect', prompts: ['What would you change?'], availability: 'after_return_or_assessment' as const },
    ];
    const guidance = guide(steps);

    const view = viewFromApi('class-49', read({ guidance }), BASE);

    expect(view.steps).toEqual([
      { key: 'understand', label: 'Understand', prompt: 'Say it in your own words.' },
      { key: 'plan', label: 'Plan', prompt: '' },
      { key: 'solve', label: 'Solve', prompt: 'Show every step.' },
      { key: 'reflect', label: 'Reflect', prompt: '' },
    ]);
  });

  it('says which book or video the activity is on, and which part of it', () => {
    const on = (over: Parameters<typeof activity>[0]) => viewFromApi('class-49', read({ activity: activity(over) }), BASE).situation.source;
    const reading = { item: { id: 'b1', title: 'Learner’s Book', kind: 'textbook' }, title: 'Learner’s Book', chapter: 'Six', from_page: 112, to_page: 124, purpose: 'p', approach: 'textbook' as const, edition_changed: false };
    expect(on({ reading })).toEqual({ kind: 'book', part: 'Six, pages 112 to 124', resource: { title: 'Learner’s Book', href: '/learn/library/b1?page=112' } });
    expect(on({ reading: { ...reading, item: null, from_page: null, to_page: null } })).toEqual({ kind: 'book', part: 'Six', resource: { title: 'Learner’s Book', href: '' } });
    expect(on({ video: { item: { id: 'v1', title: 'Profit', kind: 'video' }, title: 'Profit', from_minute: 4, to_minute: 12 } })).toEqual({ kind: 'video', part: 'minutes 4 to 12', resource: { title: 'Profit', href: '/learn/library/v1' } });
    expect(on({})).toBeNull();
  });

  it('gives the page the facts, the output and the materials the activity sets', () => {
    const view = viewFromApi('class-49', read({ activity: activity({ supporting_info: 'Printer A: UGX 9,000.', expected_output: 'A one-page plan.', materials: 'A calculator.' }) }), BASE);
    expect(view.situation).toMatchObject({ given: 'Printer A: UGX 9,000.', output: 'A one-page plan.', materials: 'A calculator.' });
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
    expect(part?.change).toEqual({ picture: { uri: `${BASE}/api/v1/site/assets/activity/beans.png` }, label: 'Transport per bag of beans', currency: 'UGX', from: 10000, to: 15000, showPercent: true });
    expect(part?.questions).toEqual([
      { kind: 'text', prompt: 'Which calculations will change?', placeholder: 'Explain what changes…' },
      { kind: 'figures', prompt: 'Recalculate the profit for beans.', fields: [{ key: 'total_cost', label: 'Total cost (UGX)' }] },
      { kind: 'choice', prompt: 'Would you keep your recommendation?', options: ['Yes', 'No'], placeholder: 'Use your figures…' },
    ]);
    expect(part?.answers).toEqual([{ text: 'Only beans.', figures: {}, choice: '' }, { text: '', figures: { total_cost: '345000' }, choice: '' }, { text: '', figures: {}, choice: '' }]);
    expect(tabsOf(viewFromApi('class-49', api, BASE)).find((t) => t.key === 'part2')?.state).toBe('open');
  });

  it('leaves the percentage to the learner where the teacher chose so, and carries each task’s resource', () => {
    const quiet = { ...detail, show_percent: false };
    const task_details = [{ competency_id: null, resource: { id: 'item-1', title: 'Buying prices', kind: 'notes' } }, { competency_id: 5, resource: null }];
    const view = viewFromApi('class-49', read({ activity: activity({ second_part: { prompt: 'Transport rose.', teacher_notes: '', detail: quiet }, task_details }), attempt: attempt({ submissions: 1 }) }), BASE);

    expect(view.partTwo?.change?.showPercent).toBe(false);
    expect(view.taskResources).toEqual([{ title: 'Buying prices', href: '/learn/library/item-1' }, null]);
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

  it('shows the learner’s squad, with its discussion closed in the server’s words until the server opens it', () => {
    const squad = { slug: 's1-maths', name: 'Business Arithmetic', members: 5, faces: ['/api/v1/site/assets/course/face-1.png'], discussion_closed: 'Discussion opens after submission' };

    const view = viewFromApi('class-49', read({ squad }), BASE);

    expect(view.squad).toEqual({ slug: 's1-maths', name: 'Business Arithmetic', members: 5, faces: [{ uri: `${BASE}/api/v1/site/assets/course/face-1.png` }], optional: false });
    expect(view.discussion?.closed).toBe('Discussion opens after submission');
    expect(view.discussion?.messages).toEqual([]);
  });

  it('draws the squad’s discussion once it is read', () => {
    const squad = { slug: 's1-maths', name: 'Business Arithmetic', members: 5, faces: [], discussion_closed: '' };
    const message = { id: 1, author: 'Amina N.', photo: '', teacher: false, mine: false, sent_at: '2026-12-24T08:12:00Z', text: 'I’d switch to maize.', replies: [] };

    const view = viewFromApi('class-49', read({ squad }), BASE, [], NOW, { squad, closed: '', write_closed: '', pinned: null, messages: [message], members: [] });

    expect(view.discussion?.closed).toBe('');
    expect(view.discussion?.messages.map((m) => m.text)).toEqual(['I’d switch to maize.']);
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

const marked = (criteria: { criterion_id: number; level: 'further_practice' | 'developing' | 'demonstrating'; marks: number | null; comment: string }[], outcome: 'assessed' | 'returned' = 'assessed') =>
  attempt({
    status: outcome,
    submissions: 1,
    work,
    reflection: 'Add transport before dividing.',
    assessment: { outcome, corrected: false, feedback: 'Divide by the full cost, including transport.', assessed_at: '2026-12-22T09:00:00Z', assessor_name: 'Mr Daniel Kato', criteria, scores: null, basis_scores: [], bases: null },
  });

const followUp = (over: Partial<ApiFollowUp> = {}): ApiFollowUp => ({
  id: 5,
  purpose: 'transfer',
  activity: { id: 32, title: 'Which printer for the programmes?', kind: 'integration' },
  source: { id: 31, title: 'Starting a School Business', kind: 'integration' },
  opens_at: '2026-12-23T05:00:00Z',
  due_at: '2026-12-30T05:00:00Z',
  status: 'open',
  completed_at: null,
  result: null,
  ...over,
});

describe('the marked result, as the Results & Feedback tab draws it', () => {
  const both = [
    { criterion_id: 1, level: 'demonstrating' as const, marks: 3, comment: 'You identified all the constraints.' },
    { criterion_id: 2, level: 'developing' as const, marks: 4, comment: '' },
  ];

  it('adds up the marks and gives each criterion the teacher’s note, or the words of the level reached', () => {
    const view = viewFromApi('class-49', read({ attempt: marked(both) }), BASE);

    expect(view.results).toMatchObject({ score: 7, max: 9, feedback: 'Divide by the full cost, including transport.', reflection: 'Add transport before dividing.', review: null });
    expect(view.results?.breakdown).toEqual([
      { name: 'Understanding', marks: 3, max: 3, level: 'Demonstrating competency', note: 'You identified all the constraints.' },
      { name: 'Calculations', marks: 4, max: 6, level: 'Developing', note: 'For one product' },
    ]);
    expect(tabsOf(view).find((t) => t.key === 'results')?.state).toBe('open');
  });

  it('offers what the teacher chose, holds hand-in for the steps marked, and folds the prompts of light support', () => {
    const steps = [
      { key: 'understand' as const, label: 'Understand', prompts: ['What are you being asked to do?', 'Which costs matter?'], availability: 'always' as const, required: true },
      { key: 'reflect' as const, label: 'Reflect', prompts: ['Is your choice safe?'], availability: 'always' as const },
    ];
    const guidance = guide(steps, { mode: 'light', explain_strategy: true, task_prompts: ['Include transport.'], after_marking: 'What surprised you?' });

    const view = viewFromApi('class-49', read({ attempt: marked(both), guidance }), BASE);

    expect(view.steps.map((s) => s.prompt)).toEqual(['Which costs matter?', '', '', 'Is your choice safe?']);
    expect(view.support).toEqual({ exam: false, folded: true, strategies: ['table', 'own'], explainStrategy: true, checks: ['answered'], taskPrompts: ['Include transport.'], required: ['understand'], files: [] });
    expect(view.results?.reflectionPrompt).toBe('What surprised you?');
    // A Reflect prompt already answered before hand-in is not asked again after marking.
    expect(viewFromApi('class-49', read({ attempt: marked(both), guidance: guide(steps) }), BASE).results?.reflectionPrompt).toBe('What would you do differently next time?');
  });

  it('asks the teacher’s question after marking, and a plain one where the teacher wrote none', () => {
    const steps = [{ key: 'reflect' as const, label: 'Reflect', prompts: ['What would you check first next time?'], availability: 'after_return_or_assessment' as const }];
    const guidance = guide(steps);

    expect(viewFromApi('class-49', read({ attempt: marked(both), guidance }), BASE).results?.reflectionPrompt).toBe('What would you check first next time?');
    expect(viewFromApi('class-49', read({ attempt: marked(both) }), BASE).results?.reflectionPrompt).toBe('What would you do differently next time?');
  });

  it('gives no score where a criterion that carries marks was given none, and still shows its level', () => {
    const view = viewFromApi('class-49', read({ attempt: marked([both[0], { ...both[1], marks: null }]) }), BASE);

    expect(view.results).toMatchObject({ score: null, max: null });
    expect(view.results?.breakdown[1]).toEqual({ name: 'Calculations', marks: null, max: 6, level: 'Developing', note: 'For one product' });
  });

  it('gives no score for an activity marked by level alone', () => {
    const levels = activity({ total_marks: null, rubric: { ...activity().rubric, criteria: activity().rubric.criteria.map((c) => ({ ...c, max_marks: null })) } });
    const view = viewFromApi('class-49', read({ activity: levels, attempt: marked(both.map((c) => ({ ...c, marks: null }))) }), BASE);

    expect(view.results).toMatchObject({ score: null, max: null });
    expect(view.results?.breakdown[0]).toEqual({ name: 'Understanding', marks: null, max: null, level: 'Demonstrating competency', note: 'You identified all the constraints.' });
  });

  it('shows the teacher’s feedback on returned work, and nothing before the teacher has marked', () => {
    const returned = viewFromApi('class-49', read({ attempt: marked(both, 'returned') }), BASE);
    const waiting = viewFromApi('class-49', read({ attempt: attempt({ status: 'submitted', submissions: 1, work }) }), BASE);

    expect(returned.results?.feedback).toBe('Divide by the full cost, including transport.');
    expect(tabsOf(returned).find((t) => t.key === 'results')?.state).toBe('open');
    expect(returned.followUp).toBeNull();
    expect(waiting.results).toBeNull();
    expect(tabsOf(waiting).find((t) => t.key === 'results')?.state).toBe('locked');
  });
});

describe('the follow-up, as its tab draws it', () => {
  const done = [
    { criterion_id: 1, level: 'demonstrating' as const, marks: 3, comment: '' },
    { criterion_id: 2, level: 'developing' as const, marks: 4, comment: '' },
  ];

  it('lists the tasks that follow this activity’s work and no other’s, the open one next', () => {
    const others = followUp({ id: 6, source: { id: 77, title: 'Another activity', kind: 'integration' } });
    const view = viewFromApi('class-49', read({ attempt: marked(done) }), BASE, [followUp(), others], NOW);

    expect(view.followUp?.items).toEqual([
      { id: 5, icon: 'clipboardCheck', thumb: null, title: 'Which printer for the programmes?', meta: 'New scenario · due 30 Dec', note: '', state: 'next', action: 'Open task', lockedText: '', href: '/learn/assignments/activity/class-49/32' },
    ]);
    expect(view.followUp).toMatchObject({ independentCheck: 'Pending', extras: [], guidance: '' });
    expect(view.results?.upNext).toEqual({ title: 'Which printer for the programmes?', meta: 'New scenario · due 30 Dec' });
    expect(tabsOf(view).find((t) => t.key === 'followup')?.state).toBe('open');
  });

  it('ticks a task that was handed in and says when one was missed', () => {
    const view = viewFromApi('class-49', read({ attempt: marked(done) }), BASE, [followUp({ id: 5, status: 'completed', completed_at: '2026-12-27T09:00:00Z' }), followUp({ id: 6, status: 'missed' })], NOW);

    expect(view.followUp?.items.map((i) => [i.state, i.meta, i.lockedText, i.href])).toEqual([
      ['completed', 'New scenario · handed in 27 Dec', '', '/learn/assignments/activity/class-49/32'],
      ['locked', 'New scenario · due 30 Dec', 'Closed on 30 Dec', ''],
    ]);
    expect(view.followUp?.independentCheck).toBe('Handed in');
    expect(view.results?.upNext).toBeNull();
  });

  it('says the independent check is assessed only once the teacher has assessed it', () => {
    const result = { assessed_at: '2026-12-29T09:00:00Z', outcomes: [] };
    const view = viewFromApi('class-49', read({ attempt: marked(done) }), BASE, [followUp({ status: 'completed', completed_at: '2026-12-27T09:00:00Z', result })], NOW);

    expect(view.followUp?.independentCheck).toBe('Assessed');
  });

  it('names what to work on from the criterion the assessed work was weakest on', () => {
    const view = viewFromApi('class-49', read({ attempt: marked(done) }), BASE, [followUp()], NOW);

    expect(view.followUp?.focus).toBe('Work on: Calculations.');
    expect(view.followUp?.skill).toBeNull();
  });

  it('takes the criterion with the smallest share of its marks where two stand at the same level', () => {
    const three = activity({ rubric: { ...activity().rubric, criteria: [criterion(1, 'Understanding', 3), criterion(2, 'Calculations', 6), criterion(3, 'Justification', 4)] } });
    const levels = [
      { criterion_id: 1, level: 'developing' as const, marks: 2, comment: '' },
      { criterion_id: 2, level: 'demonstrating' as const, marks: 6, comment: '' },
      { criterion_id: 3, level: 'developing' as const, marks: 2, comment: '' },
    ];
    const view = viewFromApi('class-49', read({ activity: three, attempt: marked(levels) }), BASE, [followUp()], NOW);

    expect(view.followUp?.focus).toBe('Work on: Justification.');
  });

  it('takes the criterion with the most marks still to gain before the smallest share, as the sample is marked', () => {
    const three = activity({ rubric: { ...activity().rubric, criteria: [criterion(1, 'Calculations', 6), criterion(2, 'Justification', 4), criterion(3, 'Reflection', 2)] } });
    const levels = [
      { criterion_id: 1, level: 'developing' as const, marks: 4, comment: '' },
      { criterion_id: 2, level: 'demonstrating' as const, marks: 4, comment: '' },
      { criterion_id: 3, level: 'developing' as const, marks: 1, comment: '' },
    ];
    const view = viewFromApi('class-49', read({ activity: three, attempt: marked(levels) }), BASE, [followUp()], NOW);

    expect(view.followUp?.focus).toBe('Work on: Calculations.');
  });

  it('has no follow-up while the teacher has set none, and none before the work is assessed', () => {
    expect(viewFromApi('class-49', read({ attempt: marked(done) }), BASE, [], NOW).followUp).toBeNull();
    expect(viewFromApi('class-49', read({ attempt: attempt({ status: 'submitted', submissions: 1, work }) }), BASE, [followUp()], NOW).followUp).toBeNull();
  });

  it('opens a practical at the same address, where it is done in the workspace that takes practicals', () => {
    const view = viewFromApi('class-49', read({ attempt: marked(done) }), BASE, [followUp({ activity: { id: 40, title: 'Measure the plot', kind: 'practical' } })], NOW);

    expect(view.followUp?.items[0].href).toBe('/learn/assignments/activity/class-49/40');
  });
});

describe('where an activity opens', () => {
  it('opens an Activity of Integration with tasks on the activity page', () => {
    expect(pageFor('class-49', activity())).toBe('/learn/assignments/activity/class-49/31');
  });

  it('leaves a practical, a project and an activity with no tasks where they are done today', () => {
    expect(pageFor('class-49', activity({ kind: 'practical' }))).toBeNull();
    expect(pageFor('class-49', activity({ kind: 'project' }))).toBeNull();
    expect(pageFor('class-49', activity({ tasks: [] }))).toBeNull();
  });
});

describe('the teacher’s scheduled plan, as the Follow-up tab draws it', () => {
  const done = [
    { criterion_id: 1, level: 'demonstrating' as const, marks: 3, comment: '' },
    { criterion_id: 2, level: 'developing' as const, marks: 4, comment: '' },
  ];
  type Plan = NonNullable<LearnerActivity['follow_up_plan']>;
  const item = (over: Partial<Plan['items'][number]>): Plan['items'][number] => ({ kind: 'book', title: 'Business Arithmetic', on: '2026-12-28', status: 'scheduled', minutes: 15, target: 'b-1', study: 2, ...over });
  const items = [
    item({ kind: 'exercise', title: 'Profit and Loss Exercise', on: '2026-12-28', minutes: 10, target: '7', study: 3 }),
    item({ kind: 'video', title: 'Understanding Percentage Profit', on: '2026-12-26', minutes: 8, status: 'completed', target: 'v-1', study: 1 }),
    item({ kind: 'squad', title: 'Business Arithmetic', on: '2026-12-29', minutes: 30, target: 's1-maths', study: 4 }),
    item({ kind: 'task', title: '', on: '2026-12-30', target: '', study: null }),
  ];
  const plan = (over: Partial<Plan> = {}): Plan => ({ message: 'Include transport in your costs.', skill: { name: 'Percentage profit', level: 'developing' }, items, ...over });
  const upcoming = followUp({ status: 'scheduled', opens_at: '2026-12-30T05:00:00Z', due_at: '2027-01-06T05:00:00Z' });
  const drawn = (over: Partial<Plan> = {}, tasks: ApiFollowUp[] = [upcoming]) => viewFromApi('class-49', read({ attempt: marked(done), follow_up_plan: plan(over) }), BASE, tasks, NOW);

  it('lists the study by day, the first thing still to do next, and the check closed and unnamed until it opens', () => {
    const view = drawn();

    expect(view.followUp?.items.map((i) => [i.title, i.meta, i.state, i.action, i.href, i.lockedText])).toEqual([
      ['Understanding Percentage Profit', 'Video lesson · 8 min', 'completed', 'Watch lesson', '/learn/library/v-1', ''],
      ['Profit and Loss Exercise', 'Exercise · 10 min · due 28 Dec', 'next', 'Start practice', '/learn/subjects/class-49?tab=exercises&exercise=7', ''],
      ['Business Arithmetic', 'Study Squad · 30 min · due 29 Dec', 'open', 'Open squad', '/learn/squads/s1-maths', ''],
      ['Independent check', 'New scenario · 15 min', 'locked', '', '', 'Opens on 30 Dec'],
    ]);
    expect(JSON.stringify(view.followUp)).not.toContain('Which printer');
    expect(tabsOf(view).find((t) => t.key === 'followup')?.state).toBe('open');
    expect(view.results?.upNext).toEqual({ title: 'Profit and Loss Exercise', meta: 'Exercise · 10 min · due 28 Dec' });
  });

  it('draws the teacher’s words and the skill at the level the work was assessed', () => {
    expect(drawn().followUp).toMatchObject({ guidance: 'Include transport in your costs.', skill: { name: 'Percentage profit', level: 'Developing' }, independentCheck: 'Pending' });
    expect(drawn({ skill: null }).followUp?.skill).toBeNull();
  });

  it('draws the check once, from the follow-up itself, when its day has come', () => {
    const view = drawn({ items: [items[1], item({ kind: 'task', title: 'Which printer for the programmes?', on: '2026-12-23', target: '32', study: null })] }, [followUp()]);

    expect(view.followUp?.items.map((i) => [i.title, i.state, i.href])).toEqual([
      ['Understanding Percentage Profit', 'completed', '/learn/library/v-1'],
      ['Which printer for the programmes?', 'next', '/learn/assignments/activity/class-49/32'],
    ]);
  });

  it('keeps a follow-up set on its own beside the plan, and has nowhere to send a learner who left the squad', () => {
    const own = followUp({ id: 9, activity: { id: 50, title: 'Measure the plot', kind: 'practical' } });
    const view = drawn({ items: [item({ kind: 'squad', target: '', study: 4 })] }, [own]);

    expect(view.followUp?.items.map((i) => [i.title, i.state, i.href])).toEqual([
      ['Business Arithmetic', 'open', ''],
      ['Measure the plot', 'next', '/learn/assignments/activity/class-49/50'],
    ]);
  });

  it('says study past its day is late and still opens it', () => {
    const view = drawn({ items: [item({ status: 'overdue', on: '2026-12-20' })] }, []);

    expect(view.followUp?.items[0]).toMatchObject({ meta: 'Textbook · 15 min · was due 20 Dec', state: 'next', href: '/learn/library/b-1', study: 2 });
  });
});
