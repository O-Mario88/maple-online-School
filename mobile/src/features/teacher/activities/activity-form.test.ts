import { mapleBases } from '@/lib/curriculum/bases';
import { mapleGrid } from '@/lib/curriculum/score-grid';

import { emptyPractical } from './practical-form';
import { emptyProject } from './project-form';
import { addCriterion, emptyForm, formFromActivity, formProblems, type ActivityForm, toActivityInput } from './activity-form';

const filled = (over: Partial<ActivityForm> = {}): ActivityForm => ({
  ...emptyForm(),
  title: ' Sharing water fairly ',
  framing: 'Use fractions',
  classLevel: 6,
  subject: 1,
  scenario: 'A borehole gives 600 litres a day.',
  tasks: ['Work out the shares', ' ', 'Recommend a plan'],
  evidence: ['data_calculations'],
  topics: [61],
  outcomes: [5],
  elements: [2],
  minutes: '80',
  criteria: [{ name: 'Compares fractions', outcome: 5, evidence: 'The table', furtherPractice: 'With help', developing: 'Mostly', demonstrating: 'Fully', maxMarks: '10' }],
  ...over,
});

describe('the Activity of Integration form', () => {
  it('starts with one empty step and one empty criterion, revision allowed', () => {
    const f = emptyForm();
    expect(f.tasks).toEqual(['']);
    expect(f.criteria).toHaveLength(1);
    expect(f.allowRevision).toBe(true);
    expect(addCriterion(f).criteria).toHaveLength(2);
  });

  it('sends what the API reads, trimmed, without blank steps', () => {
    expect(toActivityInput(filled(), true, null)).toEqual({
      kind: 'integration',
      project: null,
      practical: null,
      school_id: null,
      title: 'Sharing water fairly',
      framing: 'Use fractions',
      class_level_id: 6,
      subject_id: 1,
      scenario: 'A borehole gives 600 litres a day.',
      supporting_info: '',
      tasks: ['Work out the shares', 'Recommend a plan'],
      expected_output: '',
      materials: '',
      minutes: 80,
      evidence_kinds: ['data_calculations'],
      teacher_notes: '',
      allow_revision: true,
      topic_ids: [61],
      competency_ids: [5],
      element_ids: [2],
      construct_id: null,
      rubric: {
        title: '',
        objective: '',
        criteria: [{ name: 'Compares fractions', competency_id: 5, evidence: 'The table', descriptors: { further_practice: 'With help', developing: 'Mostly', demonstrating: 'Fully' }, max_marks: 10 }],
        score_grid: null,
        bases: [],
      },
      publish: true,
    });
    expect(toActivityInput(filled({ minutes: '', criteria: [{ ...filled().criteria[0], maxMarks: '', outcome: null }] }), false, 3)).toMatchObject({
      school_id: 3,
      minutes: null,
      publish: false,
      rubric: { criteria: [{ competency_id: null, max_marks: null }] },
    });
  });

  // Acceptance audit A38: work with no outcome was published, and full marks on it counted towards nothing.
  it('publishes only work that assesses a learning outcome', () => {
    const untied = filled({ criteria: [{ ...filled().criteria[0], outcome: null }] });
    expect(formProblems(untied, true)).toEqual(['At least one criterion must say which learning outcome it assesses, for example “Compares fractions”.']);
    expect(formProblems({ ...untied, outcomes: [] }, true)).toEqual(['Choose the learning outcome this work assesses.']);
    expect(formProblems(untied, false)).toEqual([]);
  });

  it('needs a title, class and subject to save a draft, and the whole brief to publish', () => {
    expect(formProblems(filled(), false)).toEqual([]);
    expect(formProblems(filled(), true)).toEqual([]);
    expect(formProblems(emptyForm(), false)).toEqual(['Give the activity a title.', 'Choose the class and subject.']);
    const bare = filled({ scenario: ' ', tasks: [''], evidence: [], topics: [], outcomes: [], criteria: [] });
    expect(formProblems(bare, false)).toEqual([]);
    const untouched = addCriterion(filled());
    expect(formProblems(untouched, true)).toEqual([]);
    expect(toActivityInput(untouched, true, null).rubric?.criteria).toHaveLength(1);
    expect(formProblems(filled({ criteria: [emptyForm().criteria[0]] }), true)).toEqual(['Add at least one rubric criterion.']);
    expect(formProblems(bare, true)).toEqual([
      'Describe the situation learners work in.',
      'Add at least one step.',
      'Choose the evidence learners hand in.',
      'Choose at least one topic.',
      'Add at least one rubric criterion.',
    ]);
  });

  it('checks each criterion and the numbers', () => {
    const broken = filled({
      minutes: '5',
      criteria: [{ name: '', outcome: 9, evidence: '', furtherPractice: '', developing: 'x', demonstrating: 'y', maxMarks: '101' }],
    });
    expect(formProblems(broken, false)).toEqual([
      'Minutes are a whole number from 10 to 10080.',
      'Criterion 1 needs a name.',
      'Criterion 1 needs words for all three levels.',
      'Criterion 1’s marks are a whole number from 1 to 100.',
      'Criterion 1 assesses an outcome the activity doesn’t list.',
    ]);
  });

  it('loads a draft back for editing', () => {
    const form = formFromActivity({
      kind: 'integration',
      project: null,
      practical: null,
      title: 'T',
      framing: 'F',
      class_level_id: 6,
      subject_id: 1,
      scenario: 'S',
      supporting_info: 'I',
      tasks: ['a'],
      expected_output: 'E',
      materials: 'M',
      minutes: null,
      evidence_kinds: ['observations'],
      teacher_notes: 'N',
      allow_revision: false,
      topics: [{ id: 61, name: 'Fractions' }],
      outcomes: [{ id: 5, description: 'd', topic: 61 }],
      elements: [{ id: 2, kind: 'generic_skill', code: 'c', name: 'n' }],
      rubric: {
        id: 1,
        title: 'R',
        objective: 'O',
        origin: 'school_formative',
        moderation_status: 'not_moderated',
        criteria: [{ id: 11, position: 1, name: 'C', competency_id: 5, competency: 'd', evidence: 'L', descriptors: { further_practice: 'a', developing: 'b', demonstrating: 'c' }, max_marks: null, second_part: false, part: '', aspect: '' as const }],
        score_grid: mapleGrid(),
        bases: [],
      },
      construct: null,
    });
    expect(form).toEqual({
      kind: 'integration',
      project: emptyProject(),
      practical: emptyPractical(),
      title: 'T',
      framing: 'F',
      classLevel: 6,
      subject: 1,
      scenario: 'S',
      supportingInfo: 'I',
      tasks: ['a'],
      expectedOutput: 'E',
      materials: 'M',
      minutes: '',
      evidence: ['observations'],
      teacherNotes: 'N',
      allowRevision: false,
      topics: [61],
      outcomes: [5],
      elements: [2],
      rubricTitle: 'R',
      objective: 'O',
      criteria: [{ name: 'C', outcome: 5, evidence: 'L', furtherPractice: 'a', developing: 'b', demonstrating: 'c', maxMarks: '' }],
      scoreGrid: mapleGrid(),
      bases: null,
      construct: null,
    });
  });

  it('scores an Activity of Integration on NCDC’s grid only when the teacher turns it on, and sends it whole', () => {
    expect(emptyForm().scoreGrid).toBeNull();
    const grid = { ...mapleGrid(), excellence: ' Checks the plan against next month. ' };
    expect(toActivityInput(filled({ scoreGrid: grid }), true, null).rubric?.score_grid).toEqual({ ...mapleGrid(), excellence: 'Checks the plan against next month.' });
    expect(formProblems(filled({ scoreGrid: { ...grid, coherence: { ...grid.coherence, one: '' } } }), false)).toEqual(['Say what scores 1 for coherence.']);
  });

  it('never sends a grid for a project or practical', () => {
    const project = filled({ kind: 'project', scoreGrid: mapleGrid() });
    expect(toActivityInput(project, false, null).rubric?.score_grid).toBeNull();
    expect(formProblems({ ...project, scoreGrid: { ...mapleGrid(), excellence: '' } }, false)).not.toContain('Say what earns the excellence point.');
  });

  it('scores an Advanced Secondary Activity of Integration on its bases, for the construct it assesses', () => {
    const scale = { byConstructs: true, constructs: [101, 102] };
    const bases = mapleBases();
    expect(formProblems(filled(), true, scale)).toEqual(['Give the activity its bases of assessment before publishing it.']);
    expect(formProblems(filled({ bases }), true, scale)).toEqual(['Choose the construct this activity assesses.']);
    expect(formProblems(filled({ bases, construct: 7 }), false, scale)).toEqual(['Choose a construct of the activity’s topics.']);
    expect(formProblems(filled({ bases: [{ ...bases[0], two: '' }, bases[1]], construct: 101 }), false, scale)).toEqual(['Say what scores 2 for basis 1.']);
    expect(formProblems(filled({ bases, construct: 101 }), true, scale)).toEqual([]);
    // A subject whose topics link to no construct yet publishes without one.
    expect(formProblems(filled({ bases }), true, { byConstructs: true, constructs: [] })).toEqual([]);

    const input = toActivityInput(filled({ bases: [{ ...bases[0], name: ' Interpreting the task ' }, bases[1]], construct: 101, scoreGrid: mapleGrid() }), true, null, scale);
    expect(input.construct_id).toBe(101);
    expect(input.rubric?.bases?.map((b) => b.name)).toEqual(['Interpreting the task', 'Generating ideas']);
    // The grid a teacher wrote before choosing the subject stays in the form but isn't sent.
    expect(input.rubric?.score_grid).toBeNull();
  });

  it('sends bases and a construct only where the subject is assessed by constructs', () => {
    const lower = toActivityInput(filled({ bases: mapleBases(), construct: 101, scoreGrid: mapleGrid() }), true, null);
    expect(lower.rubric?.bases).toEqual([]);
    expect(lower.construct_id).toBeNull();
    expect(lower.rubric?.score_grid).toEqual(mapleGrid());
    expect(formProblems(filled({ bases: [] }), true)).toEqual([]);
  });

  // An activity may carry a second part the learner meets after handing in (docs/learning-framework.md, step 6). The
  // form has no control for it yet, so an edit must carry it through untouched and never drop it.
  it('keeps an activity’s second part and the criteria that assess it through an edit', () => {
    const criterion = (id: number, second_part: boolean) => ({ id, position: id, name: `C${id}`, competency_id: null, competency: '', evidence: 'L', descriptors: { further_practice: 'a', developing: 'b', demonstrating: 'c' }, max_marks: 2, second_part, part: '' as const, aspect: second_part ? ('' as const) : ('reasoning' as const) });
    const form = formFromActivity({
      kind: 'integration',
      project: null,
      practical: null,
      title: 'Maize or beans?',
      framing: 'F',
      class_level_id: 6,
      subject_id: 1,
      scenario: 'S',
      supporting_info: '',
      tasks: ['a'],
      expected_output: 'E',
      materials: '',
      minutes: 80,
      evidence_kinds: ['data_calculations'],
      teacher_notes: 'N',
      allow_revision: true,
      topics: [{ id: 61, name: 'Business Arithmetic' }],
      outcomes: [],
      elements: [],
      rubric: { id: 1, title: 'R', objective: 'O', origin: 'maple_formative', moderation_status: 'not_moderated', criteria: [criterion(11, false), criterion(12, true)], score_grid: null, bases: [] },
      construct: null,
      second_part: { prompt: 'Bean transport goes up.', teacher_notes: 'Maize now wins.', detail: null },
    });
    const input = toActivityInput(form, true, null);
    expect(input.second_part).toEqual({ prompt: 'Bean transport goes up.', teacher_notes: 'Maize now wins.' });
    expect(input.rubric?.criteria?.map((c) => c.second_part ?? false)).toEqual([false, true]);
    expect('situation' in input).toBe(false);
    expect('hero_picture' in input).toBe(false);
    expect('learning_goals' in input).toBe(false);
  });

  // The learner's activity page draws the situation as a table and the second part as questions. The form has no
  // control for those either, so an edit carries them through as they were stored.
  it('keeps the situation’s table, the picture, what is learnt and the second part’s questions through an edit', () => {
    const situation = { title: 'Business details', columns: [{ label: 'Maize', picture: '' }], rows: [{ label: 'Price', short: 'Price', cells: [{ amount: 80000, currency: 'UGX' }] }] };
    const detail = { challenge: 'condition' as const, minutes: 10, show_percent: false, squad_before: false, title: 'What if the cost changes?', intro: '', heading: 'Revisit your decision', table_note: '', change: null, questions: [{ kind: 'text' as const, prompt: 'Which calculations will change?', placeholder: '', fields: [], options: [] }] };
    const stored = {
      kind: 'integration' as const, project: null, practical: null, title: 'Maize or beans?', framing: 'F', class_level_id: 6, subject_id: 1, scenario: 'S',
      supporting_info: '', tasks: ['a'], expected_output: 'E', materials: '', minutes: 80, evidence_kinds: ['data_calculations' as const], teacher_notes: 'N',
      allow_revision: true, topics: [{ id: 61, name: 'Business Arithmetic' }], outcomes: [], elements: [], construct: null,
      rubric: { id: 1, title: 'R', objective: 'O', origin: 'maple_formative' as const, moderation_status: 'not_moderated' as const, criteria: [], score_grid: null, bases: [] },
    };
    const input = toActivityInput(formFromActivity({ ...stored, situation, hero_picture: '/api/v1/site/assets/learner/act-hero.png', learning_goals: ['Calculate total costs'], second_part: { prompt: 'P', teacher_notes: '', detail } }), true, null);
    expect(input.situation).toEqual(situation);
    expect(input.hero_picture).toBe('/api/v1/site/assets/learner/act-hero.png');
    expect(input.learning_goals).toEqual(['Calculate total costs']);
    expect(input.second_part).toEqual({ prompt: 'P', teacher_notes: '', detail });
  });

  it('sends no second part for an activity without one', () => {
    const input = toActivityInput(filled(), true, null);
    expect('second_part' in input).toBe(false);
    expect(input.rubric?.criteria?.some((c) => 'second_part' in c)).toBe(false);
  });
});
