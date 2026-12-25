import { emptyForm, formFromActivity, formProblems, toActivityInput, type ActivityForm } from './activity-form';
import { emptyMilestone, emptyProject, type ProjectPart } from './project-form';

const brief = (over: Partial<ProjectPart> = {}): ProjectPart => ({
  ...emptyProject(),
  type: 'agricultural',
  drivingQuestion: ' Which bed feeds the most learners? ',
  objectives: ['Measure each bed’s yield', ' '],
  weeks: '4',
  safety: ' Wash your hands. ',
  milestones: [
    { title: ' Plan the beds ', description: '', evidence: 'research_notes', dueOn: '2027-02-01' },
    { title: 'Record the harvest', description: 'Weigh weekly', evidence: 'data_calculations', dueOn: '' },
    emptyMilestone(),
  ],
  ...over,
});

const project = (over: Partial<ActivityForm> = {}, part: Partial<ProjectPart> = {}): ActivityForm => ({
  ...emptyForm('project'),
  title: 'A school garden',
  classLevel: 6,
  subject: 1,
  scenario: 'Which bed feeds the most learners?',
  expectedOutput: 'A report with a table of yields',
  topics: [61],
  outcomes: [5],
  criteria: [{ name: 'Compares yields', outcome: 5, evidence: '', furtherPractice: 'With help', developing: 'Mostly', demonstrating: 'Fully', maxMarks: '' }],
  project: brief(part),
  ...over,
});

describe('the project form', () => {
  it('starts as an individual project that asks for a proposal, with one objective and one milestone', () => {
    const f = emptyForm('project');
    expect(f.kind).toBe('project');
    expect(f.project).toEqual(emptyProject());
    expect(f.project.grouping).toBe('individual');
    expect(f.project.drivingQuestion).toBe('');
    expect(f.project.proposalRequired).toBe(true);
    expect(f.project.objectives).toEqual(['']);
    expect(f.project.milestones).toEqual([emptyMilestone()]);
  });

  it('sends a project with its brief and no steps, evidence kinds or minutes, leaving blank rows out', () => {
    const input = toActivityInput(project({ tasks: ['Left from before'], evidence: ['observations'], minutes: '40' }), true, null);
    expect(input.kind).toBe('project');
    expect(input.tasks).toEqual([]);
    expect(input.evidence_kinds).toEqual([]);
    expect(input.minutes).toBeNull();
    expect(input.project).toEqual({
      driving_question: 'Which bed feeds the most learners?',
      type: 'agricultural',
      grouping: 'individual',
      group_size: null,
      objectives: ['Measure each bed’s yield'],
      weeks: 4,
      safety: 'Wash your hands.',
      reflection_prompt: '',
      defence_question: '',
      first_question: '',
      proposal_required: true,
      milestones: [
        { title: 'Plan the beds', description: '', evidence_kind: 'research_notes', due_on: '2027-02-01' },
        { title: 'Record the harvest', description: 'Weigh weekly', evidence_kind: 'data_calculations', due_on: null },
      ],
    });
  });

  it('sends a group size only for a group project', () => {
    expect(toActivityInput(project({}, { grouping: 'group', groupSize: '4' }), true, 3).project?.group_size).toBe(4);
    expect(toActivityInput(project({}, { grouping: 'individual', groupSize: '4' }), true, 3).project?.group_size).toBeNull();
  });

  it('keeps an Activity of Integration free of a brief', () => {
    const input = toActivityInput({ ...emptyForm(), title: 'Water', classLevel: 6, subject: 1 }, false, null);
    expect(input.kind).toBe('integration');
    expect(input.project).toBeNull();
  });

  it('can be published once the brief is whole', () => {
    expect(formProblems(project(), true)).toEqual([]);
  });

  it('says what a project still lacks before publishing, in the API’s order', () => {
    const f = project({ scenario: ' ', expectedOutput: '', topics: [] }, { type: null, objectives: [' '], weeks: '', milestones: [emptyMilestone()] });
    expect(formProblems(f, true)).toEqual([
      'Choose the kind of project.',
      'Describe the problem the project addresses.',
      'Add at least one project objective.',
      'Say what the project delivers.',
      'Give the project’s duration in weeks.',
      'Add at least one milestone.',
      'Choose at least one topic.',
    ]);
  });

  it('lets a draft be saved with the brief half written, never with a wrong number or date', () => {
    expect(formProblems(project({ scenario: '' }, { objectives: [''], milestones: [emptyMilestone()] }), false)).toEqual([]);
    expect(
      formProblems(
        project({}, { grouping: 'group', groupSize: '1', weeks: '41', milestones: [{ title: '', description: 'x', evidence: 'progress_report', dueOn: '1 Feb' }] }),
        false,
      ),
    ).toEqual([
      'A group has 2 to 8 learners.',
      'The duration is a whole number of weeks from 1 to 40.',
      'Milestone 1 needs a title.',
      'Milestone 1’s date is written as YYYY-MM-DD, like 2027-02-01.',
    ]);
  });

  it('opens a saved project back in the form', () => {
    const f = formFromActivity({
      title: 'A school garden',
      framing: '',
      class_level_id: 6,
      subject_id: 1,
      scenario: 'Which bed?',
      supporting_info: '',
      tasks: [],
      expected_output: 'A report',
      materials: '',
      minutes: null,
      evidence_kinds: [],
      teacher_notes: '',
      allow_revision: true,
      topics: [{ id: 61, name: 'Fractions' }],
      outcomes: [{ id: 5, description: 'Compares', topic: 61 }],
      elements: [],
      rubric: { id: 1, title: '', objective: '', origin: 'school_formative', moderation_status: 'not_moderated', criteria: [], score_grid: null, bases: [] },
      construct: null,
      kind: 'project',
      practical: null,
      project: {
        driving_question: 'Which bed feeds most?',
        type: 'agricultural',
        grouping: 'group',
        group_size: 3,
        objectives: ['Measure'],
        weeks: 4,
        safety: '',
        reflection_prompt: 'What next?',
        defence_question: 'Which part did you do?',
        first_question: 'Which bed will yield most?',
        proposal_required: false,
        milestones: [{ id: 9, position: 1, title: 'Plan', description: '', evidence_kind: 'research_notes', due_on: null }],
      },
    });
    expect(f.kind).toBe('project');
    expect(f.project).toEqual({
      drivingQuestion: 'Which bed feeds most?',
      type: 'agricultural',
      grouping: 'group',
      groupSize: '3',
      objectives: ['Measure'],
      weeks: '4',
      safety: '',
      reflectionPrompt: 'What next?',
      defenceQuestion: 'Which part did you do?',
      firstQuestion: 'Which bed will yield most?',
      proposalRequired: false,
      milestones: [{ title: 'Plan', description: '', evidence: 'research_notes', dueOn: '' }],
    });
  });
});
