import { emptyForm, formFromActivity, formProblems, toActivityInput, evidenceKindsFor, type ActivityForm } from './activity-form';
import { assessmentProblems, emptyAssessment, setCriterion, toAssessmentInput, type RubricCriterion } from './assessment';
import { emptyPractical, practicalFromBrief, toPracticalInput } from './practical-form';

const boiling = (over: Partial<ActivityForm> = {}): ActivityForm => ({
  ...emptyForm('practical'),
  title: 'Boiling water with and without a lid',
  classLevel: 6,
  subject: 1,
  practical: { objectives: [' Measure boiling time ', ''], preparation: ' Fill both pans. ', safety: ' Hold pans with a cloth. ', supervision: 'supervised', alternative: '' },
  tasks: ['Heat the first pan', ' ', 'Heat the second pan with a lid'],
  materials: 'Two pans, a stove',
  evidence: ['observations', 'conclusion'],
  topics: [61],
  outcomes: [5],
  criteria: [{ name: 'Records the readings', outcome: 5, evidence: '', furtherPractice: 'a', developing: 'b', demonstrating: 'c', maxMarks: '' }],
  ...over,
});

describe('a practical in Create Assignment', () => {
  it('starts supervised with one empty objective and offers a practical’s own evidence', () => {
    expect(emptyForm('practical').practical).toEqual(emptyPractical());
    expect(emptyPractical()).toEqual({ objectives: [''], preparation: '', safety: '', supervision: 'supervised', alternative: '' });
    expect(evidenceKindsFor('practical')).toEqual(['observations', 'data_calculations', 'analysis', 'conclusion']);
    expect(evidenceKindsFor('integration')).toEqual(['written_report', 'data_calculations', 'observations', 'recommended_solution']);
  });

  it('sends its brief, procedure and record, and no project brief', () => {
    expect(toActivityInput(boiling(), true, null)).toMatchObject({
      kind: 'practical',
      project: null,
      practical: { objectives: ['Measure boiling time'], preparation: 'Fill both pans.', safety: 'Hold pans with a cloth.', supervision: 'supervised', alternative: '' },
      tasks: ['Heat the first pan', 'Heat the second pan with a lid'],
      materials: 'Two pans, a stove',
      evidence_kinds: ['observations', 'conclusion'],
    });
    expect(toActivityInput(emptyForm('integration'), false, null).practical).toBeNull();
  });

  it('asks for what the API needs to publish, in its order', () => {
    expect(formProblems(boiling(), true)).toEqual([]);
    const bare = boiling({ practical: emptyPractical(), materials: '', tasks: [''], evidence: [], topics: [] });
    expect(formProblems(bare, true)).toEqual([
      'Add at least one learning objective.',
      'List the materials learners need.',
      'Give the safety precautions.',
      'Add at least one procedure step.',
      'Choose what learners record.',
      'Choose at least one topic.',
    ]);
    expect(formProblems(bare, false)).toEqual([]);
    const nine = boiling({ practical: { ...boiling().practical, objectives: Array.from({ length: 9 }, (_, i) => `Objective ${i}`) } });
    expect(formProblems(nine, false)).toEqual(['A practical has at most 8 objectives.']);
  });

  it('comes back into the form from a saved practical', () => {
    const brief = { objectives: ['Measure'], preparation: 'Fill', safety: 'Cloth', supervision: 'independent' as const, alternative: 'A partner pours' };
    expect(practicalFromBrief(brief)).toEqual(brief);
    expect(practicalFromBrief({ ...brief, objectives: [] }).objectives).toEqual(['']);
    expect(toPracticalInput(practicalFromBrief(brief))).toEqual(brief);
    const form = formFromActivity({
      kind: 'practical',
      project: null,
      practical: brief,
      title: 'Boiling',
      framing: '',
      class_level_id: 6,
      subject_id: 1,
      scenario: '',
      supporting_info: '',
      tasks: ['Heat'],
      expected_output: '',
      materials: 'Pans',
      minutes: null,
      evidence_kinds: ['observations'],
      teacher_notes: '',
      allow_revision: true,
      topics: [],
      outcomes: [],
      elements: [],
      rubric: { id: 1, title: '', objective: '', origin: 'school_formative', moderation_status: 'not_moderated', criteria: [], score_grid: null, bases: [] },
      construct: null,
    });
    expect(form.kind).toBe('practical');
    expect(form.practical).toEqual(brief);
  });
});

const criteria: RubricCriterion[] = [
  { id: 11, position: 1, name: 'Records the readings', competency_id: null, competency: '', evidence: '', descriptors: { further_practice: 'a', developing: 'b', demonstrating: 'c' }, max_marks: null, second_part: false, part: '', aspect: '' as const },
];

describe('verifying a practical in Marking', () => {
  const levelled = setCriterion(emptyAssessment(criteria), 11, { level: 'developing' });

  it('starts with no method and sends none when none is chosen', () => {
    expect(emptyAssessment(criteria).verification).toEqual({ method: null, alternativeUsed: false, note: '' });
    expect(toAssessmentInput(levelled, criteria, 'assessed').verification).toBeNull();
  });

  it('needs to know how a supervised practical was seen before it is assessed, not before it is returned', () => {
    expect(assessmentProblems(levelled, criteria, 'assessed', true, true)).toEqual(['Say how you saw the learner carry out the practical. A video alone is not proof.']);
    expect(assessmentProblems({ ...levelled, feedback: 'Repeat the second reading.' }, criteria, 'returned', true, true)).toEqual([]);
    expect(assessmentProblems(levelled, criteria, 'assessed', true, false)).toEqual([]);
  });

  it('sends how the teacher saw it, with a trimmed note', () => {
    const seen = { ...levelled, verification: { method: 'in_person' as const, alternativeUsed: true, note: '  A partner poured. ' } };
    expect(assessmentProblems(seen, criteria, 'assessed', true, true)).toEqual([]);
    expect(toAssessmentInput(seen, criteria, 'assessed').verification).toEqual({ method: 'in_person', alternative_used: true, note: 'A partner poured.' });
  });
});
