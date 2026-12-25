/** The activity form on the Go API: its lists, what a save sends, and how a stored form opens again. */
import type { StaffActivity } from '../activities/activity-form';
import { CHOICES, DRAFT, EAST, MIXED, PHYSICS, WEST } from './form-live.fixtures';
import { classOf, draftOf, follow, formOf, inputOf, listsOf, placeKeys, savable, unfinished } from './form-live';
import { emptyDraft } from './form-page';

const CLASSES = [EAST, WEST, PHYSICS, MIXED];
const NOW = new Date('2026-12-25T08:00:00Z');
const lists = (draft = DRAFT) => listsOf(CLASSES, CHOICES, draft, 'http://api.test');

describe('the lists', () => {
  it('offers each class once, with the subjects its teacher takes there', () => {
    expect(lists().classes).toEqual([
      { key: '5:Senior 1 East', label: 'Senior 1 East', programme: 'Uganda · Lower Secondary' },
      { key: '5:Senior 1 West', label: 'Senior 1 West', programme: 'Uganda · Lower Secondary' },
      { key: 'c52', label: 'S1 Remedial maths', programme: 'Uganda · Lower Secondary' },
    ]);
    expect(lists().subjects.map((s) => s.label)).toEqual(['Mathematics', 'Physics']);
    expect(classOf(CLASSES, { ...DRAFT, subject: '4' })?.id).toBe(51);
    expect(classOf(CLASSES, emptyDraft())).toBeNull();
  });

  it('keeps two classes of one stream and subject apart', () => {
    const twin = { ...EAST, id: 60, title: 'Mathematics, evening' };
    expect(placeKeys([EAST, twin])).toEqual(new Map([[49, 'c49'], [60, 'c60']]));
    expect(listsOf([EAST, twin], null, emptyDraft(), '').classes.map((c) => c.label)).toEqual(['Senior 1 East · Mathematics', 'Senior 1 East · Mathematics, evening']);
  });

  it('shows the topic’s outcomes for the subtopic, and any already chosen', () => {
    expect(lists().outcomes.map((o) => o.key)).toEqual(['31', '32']);
    expect(lists({ ...DRAFT, outcomes: ['33'] }).outcomes.map((o) => o.key)).toEqual(['31', '32', '33']);
    expect(lists({ ...DRAFT, topic: '12', subtopic: '' }).outcomes).toEqual([{ key: '41', label: 'List a set', verified: false }]);
    expect(lists().topics.map((t) => t.term)).toEqual(['Term 3', '']);
  });

  it('suggests a skill from the syllabus or from what learners are asked to do', () => {
    expect(lists().skills.filter((s) => s.suggested).map((s) => s.key)).toEqual(['71', '72']);
    const bare = { ...emptyDraft(), topic: '12' };
    expect(lists(bare).skills.some((s) => s.suggested)).toBe(false);
    expect(lists({ ...bare, participation: 'group' }).skills.filter((s) => s.suggested).map((s) => s.key)).toEqual(['73']);
  });

  it('offers only follow-up tasks on an outcome the activity marks', () => {
    expect(lists().followUpTasks).toEqual([{ key: '91', label: 'Comparing printing suppliers', meta: '15 minutes · 10 marks · no guidance' }]);
    expect(lists(emptyDraft()).followUpTasks[1].meta).toBe('marked by level · no guidance');
  });

  it('serves faces from the API and offers only evidence that can be stored', () => {
    expect(lists().learners.map((l) => l.face)).toEqual([{ uri: 'http://api.test/media/r.jpg' }, null]);
    expect(lists().resources.map((r) => r.label)).toEqual(['Business arithmetic notes', 'Profit and loss revision (video)']);
    expect(lists().evidence.map((e) => e.key)).toEqual(['written_report', 'data_calculations', 'comparison_table', 'recommended_solution', 'research_report']);
  });
});

describe('what changing one choice does to the others', () => {
  it('keeps the curriculum when only the stream changes, and lets the chosen learners go', () => {
    const chosen = { ...DRAFT, settings: { ...DRAFT.settings, to: 'learners' as const, chosen: ['76'] } };
    const next = follow(chosen, { classId: '5:Senior 1 West' }, CLASSES, CHOICES);
    expect([next.topic, next.outcomes, next.settings.chosen]).toEqual(['11', ['31', '32'], []]);
  });

  it('clears what belongs to the old subject', () => {
    const next = follow(DRAFT, { subject: '4' }, CLASSES, CHOICES);
    expect([next.topic, next.subtopic, next.outcomes, next.skills, next.followUp.task]).toEqual(['', '', [], [], '']);
    expect(next.tasks.every((t) => t.outcome === '' && t.resource === '')).toBe(true);
    expect(next.criteria.every((c) => c.outcome === '')).toBe(true);
  });

  it('takes the only subject of a class', () => {
    expect(follow(emptyDraft(), { classId: '5:Senior 1 West' }, CLASSES, null).subject).toBe('3');
    expect(follow(emptyDraft(), { classId: '5:Senior 1 East' }, CLASSES, null).subject).toBe('');
  });

  it('clears the outcomes of another topic, and the tasks linked to an outcome taken away', () => {
    expect(follow(DRAFT, { topic: '12' }, CLASSES, CHOICES).outcomes).toEqual([]);
    const next = follow(DRAFT, { outcomes: ['32'] }, CLASSES, CHOICES);
    expect(next.tasks.map((t) => t.outcome)).toEqual(['', '32', '32', '32', '']);
  });

  it('holds discussion until hand-in for an exam', () => {
    const open = { ...DRAFT, settings: { ...DRAFT.settings, discussion: 'open' as const } };
    expect(follow(open, { guidance: { ...open.guidance, mode: 'exam' } }, CLASSES, CHOICES).settings.discussion).toBe('after_hand_in');
  });
});

describe('what a save sends', () => {
  const sent = inputOf(DRAFT, EAST, { publish: true, before: null });

  it('places the activity in the class, its curriculum and its dates', () => {
    expect(sent).toMatchObject({
      kind: 'integration', format: '', title: 'Starting a School Business', class_level_id: 8, subject_id: 3, school_id: 5, minutes: DRAFT.minutes ? Number(DRAFT.minutes) : null,
      topic_ids: [11], competency_ids: [31, 32], element_ids: [71, 72], publish: true, allow_revision: true, discussion: 'after_hand_in',
      due_at: '2026-12-28T14:00:00.000Z',
      settings: { purpose: 'regular', difficulty: 'intermediate', participation: 'individual', opens_at: '2026-12-20T21:00:00.000Z', audience: { to: 'class', class_id: 49, squad_ids: [], learner_ids: [] } },
    });
    expect(inputOf({ ...DRAFT, type: 'case_study' }, EAST, { publish: false, before: null }).format).toBe('case_study');
  });

  it('sends amounts as money and other cells as words', () => {
    expect(sent.situation?.rows[0].cells[0]).toEqual({ amount: 80000, currency: 'UGX' });
    expect(sent.situation?.rows[3].cells[0]).toEqual({ text: '5 bags' });
  });

  it('sends each task with its outcome, resource and prompt', () => {
    expect(sent.tasks).toHaveLength(5);
    expect(sent.task_details?.[3]).toEqual({ competency_id: 32, resource_id: '0b8f' });
    expect(sent.guidance).toMatchObject({ mode: 'guided', detail: { explain_strategy: true, task_prompts: DRAFT.tasks.map((t) => t.prompt) } });
    expect(sent.guidance?.detail?.steps?.understand).toEqual({ prompts: DRAFT.guidance.steps.understand.prompts, required: true, photos: true });
    expect(inputOf({ ...DRAFT, guidance: { ...DRAFT.guidance, mode: 'none' } }, EAST, { publish: false, before: null }).guidance?.mode).toBe('independent');
  });

  it('keeps what only the teacher reads in the teacher’s guide', () => {
    expect(sent.teacher_guide?.expected).toHaveProperty('solve', DRAFT.guidance.steps.solve.expected);
    expect(sent.teacher_guide?.results).toHaveLength(6);
    const { teacher_guide: _guide, form: _form, ...learnerSide } = sent;
    expect(JSON.stringify(learnerSide)).not.toContain('13.04%');
  });

  it('sends Part 2 with its change, its questions and its criterion', () => {
    expect(sent.second_part?.detail?.change).toMatchObject({ label: 'Transport for beans', currency: 'UGX', from: 10000, to: 15000, per: 'per bag' });
    expect(sent.second_part?.detail?.questions.map((q) => q.kind)).toEqual(['text', 'figures', 'choice']);
    expect(sent.second_part?.prompt).toContain('rises from UGX 10,000 to UGX 15,000');
    expect(sent.rubric?.criteria?.map((c) => [c.part, c.second_part])).toEqual([['understand', false], ['plan', false], ['solve', false], ['solve', false], ['reflect', false], ['', true]]);
  });

  it('sends the follow-up rule, and takes it away when it is off', () => {
    expect(sent.follow_up_rule).toEqual({ on: true, task_id: 91, purpose: 'reassessment', category: 'independent', receivers: 'performance', below: 60, rules: ['calculation', 'independent'], retention: true });
    expect(inputOf({ ...DRAFT, followUp: { ...DRAFT.followUp, on: false } }, EAST, { publish: false, before: null }).follow_up_rule).toEqual({ on: false });
  });

  it('leaves unfinished parts out of a draft and keeps them in the form', () => {
    const half = { ...DRAFT, table: { columns: ['Maize'], rows: [{ label: 'Price', cells: [''] }] }, criteria: DRAFT.criteria.map((c) => (c.part === 'two' ? { ...c, name: '' } : c)) };
    const body = inputOf(half, EAST, { publish: false, before: null });
    expect(body.situation).toBeNull();
    expect(body.second_part).toBeNull();
    expect(body.rubric?.criteria?.some((c) => c.second_part)).toBe(false);
    expect(draftOf(body.form, CLASSES, EAST.id)).toEqual(half);
  });

  it('keeps the pictures and headings the form has no box for', () => {
    const before = {
      hero_picture: '/api/v1/site/assets/activity/hero.png', learning_goals: ['Compare profit'], framing: 'F', supporting_info: '', expected_output: 'E', materials: 'M', teacher_notes: 'N', term_id: 3,
      situation: { title: 'Business details', columns: [{ label: 'Maize', picture: '/p.png' }], rows: [{ label: DRAFT.table?.rows[0].label, short: 'Buy per bag', cells: [] }] },
      second_part: { prompt: 'x', teacher_notes: 'y', detail: { heading: 'Think again', table_note: 'Old prices', change: { picture: '/b.png' } } },
    } as unknown as StaffActivity;
    const body = inputOf(DRAFT, EAST, { publish: true, before });
    expect(body).toMatchObject({ hero_picture: before.hero_picture, learning_goals: ['Compare profit'], materials: 'M', term_id: 3, situation: { title: 'Business details' } });
    expect(body.situation?.columns.map((c) => c.picture)).toEqual(['/p.png', '']);
    expect(body.situation?.rows[0].short).toBe('Buy per bag');
    expect(body.second_part?.detail).toMatchObject({ heading: 'Think again', table_note: 'Old prices', change: { picture: '/b.png' } });
  });

  it('keeps what each line of a book report scores, through a new name and a new order', () => {
    const [first, second, third] = DRAFT.criteria;
    const before = { rubric: { criteria: [{ name: first.name, aspect: 'understanding' }, { name: 'An older name', aspect: 'evidence' }, { name: third.name, aspect: 'reasoning' }] } } as unknown as StaffActivity;
    const sent = (criteria: typeof DRAFT.criteria) => inputOf({ ...DRAFT, criteria }, EAST, { publish: false, before }).rubric?.criteria?.map((c) => c.aspect);
    expect(sent([first, second, third])).toEqual(['understanding', 'evidence', 'reasoning']);
    expect(sent([third, first])).toEqual(['reasoning', 'understanding']);
    expect(inputOf(DRAFT, EAST, { publish: false, before: null }).rubric?.criteria?.every((c) => c.aspect === '')).toBe(true);
  });
});

describe('saving and opening', () => {
  it('saves once there is a title, a class and a subject', () => {
    expect(savable(emptyDraft(), null)).toBe(false);
    expect(savable({ ...emptyDraft(), title: ' ' }, EAST)).toBe(false);
    expect(savable({ ...emptyDraft(), title: 'Soil' }, EAST)).toBe(true);
  });

  it('says what a publish would otherwise leave out', () => {
    expect(unfinished(DRAFT, NOW)).toEqual([]);
    const { change } = DRAFT.partTwo;
    expect(unfinished({ ...DRAFT, table: { columns: ['Maize'], rows: [{ label: '', cells: ['3'] }] } }, NOW)[0]).toMatch(/table/);
    expect(unfinished({ ...DRAFT, partTwo: { ...DRAFT.partTwo, change: { ...change, to: '' } } }, NOW)[0]).toMatch(/figure that changes/);
    expect(unfinished({ ...DRAFT, partTwo: { ...DRAFT.partTwo, change: { label: '', currency: '', from: '', to: '', per: '' } } }, NOW)).toEqual([]);
    expect(unfinished({ ...DRAFT, settings: { ...DRAFT.settings, due: '24/12/2026' } }, NOW)[0]).toMatch(/passed/);
  });

  it('opens a stored form in the class it was given to, and refuses one it cannot read', () => {
    expect(draftOf(JSON.parse(JSON.stringify(formOf(DRAFT))), CLASSES, 50)).toEqual({ ...DRAFT, classId: '5:Senior 1 West' });
    expect(draftOf(null, CLASSES, 49)).toBeNull();
    expect(draftOf({ title: 'Old' }, CLASSES, 49)).toBeNull();
    expect(draftOf({ version: 1, draft: { title: 'Short' } }, CLASSES, null)).toMatchObject({ title: 'Short', tasks: [], guidance: { mode: 'guided' } });
  });
});
