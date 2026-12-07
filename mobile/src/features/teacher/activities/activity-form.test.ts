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
      rubric: {
        title: '',
        objective: '',
        criteria: [{ name: 'Compares fractions', competency_id: 5, evidence: 'The table', descriptors: { further_practice: 'With help', developing: 'Mostly', demonstrating: 'Fully' }, max_marks: 10 }],
        score_grid: null,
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
        criteria: [{ id: 11, position: 1, name: 'C', competency_id: 5, competency: 'd', evidence: 'L', descriptors: { further_practice: 'a', developing: 'b', demonstrating: 'c' }, max_marks: null }],
        score_grid: mapleGrid(),
      },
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
});
