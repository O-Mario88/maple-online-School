import { activityLine, attemptBadge, type ActivityAttempt, type ActivityDetail, canChange, criterionResults, draftOf, EVIDENCE_LABELS, emptyDraft, LEVEL_LABELS, handInKey, missingEvidence, parseActivity, readRevision, toAttemptInput, type ActivitySummary, verificationLine } from './activity';

const summary = (over: Partial<ActivitySummary> = {}): ActivitySummary => ({
  id: 7,
  title: 'Sharing water fairly',
  framing: 'Use fractions to share a village’s water.',
  origin: 'school',
  status: 'published',
  steps: 3,
  due_at: null,
  attempt_status: '',
  outcomes_verified: false,
  ...over,
});

const criterion = (id: number, competency_id: number | null, max_marks: number | null) => ({
  id,
  position: id,
  name: `Criterion ${id}`,
  competency_id,
  competency: competency_id === null ? '' : 'Compares fractions',
  evidence: '',
  descriptors: { further_practice: 'With help', developing: 'Mostly', demonstrating: 'Fully' },
  max_marks,
  second_part: false,
  part: '' as const,
  aspect: '' as const,
});

const activity = (over: Partial<ActivityDetail> = {}): ActivityDetail => ({
  id: 7,
  kind: 'integration',
  construct: null,
  second_part: null,
  has_second_part: false,
  total_marks: null,
  situation: null,
  hero_picture: '',
  learning_goals: [],
  discussion: 'after_hand_in',
  guidance_draft: null, settings: null, teacher_guide: null, form: null, format: '', follow_up_rule: null, reading: null, video: null, task_details: [],
  follow_up_only: false,
  project: null,
  practical: null,
  title: 'Sharing water fairly',
  framing: '',
  class_level_id: 6,
  class_name: 'P6',
  subject_id: 1,
  subject_name: 'Mathematics',
  term_id: null,
  term_name: '',
  scenario: 'A borehole gives 600 litres a day.',
  supporting_info: '',
  tasks: ['Work out the shares', 'Recommend a plan'],
  expected_output: '',
  materials: '',
  minutes: 80,
  evidence_kinds: ['data_calculations', 'recommended_solution'],
  teacher_notes: '',
  origin: 'school',
  school_id: 1,
  school_name: 'Kampala Hill School',
  author_name: 'Ms Nakato',
  allow_revision: true,
  due_at: null,
  status: 'published',
  published_at: '2026-12-01T08:00:00Z',
  updated_at: '2026-12-01T08:00:00Z',
  outcomes_verified: false,
  topics: [],
  outcomes: [],
  elements: [],
  rubric: { id: 1, title: 'Sharing water fairly', objective: '', origin: 'school_formative', moderation_status: 'not_moderated', criteria: [criterion(11, 5, 10), criterion(12, null, null)], score_grid: null, bases: [] },
  ...over,
});

const attempt = (over: Partial<ActivityAttempt> = {}): ActivityAttempt => ({
  id: 3,
  status: 'in_progress',
  revision: 3,
  verification: null,
  understanding: '',
  plan: 'Count people first.',
  response: '',
  evidence: { data_calculations: { text: '600 ÷ 40 = 15' } },
  self_assessment: { '11': 'developing' },
  reflection: '',
  submissions: 0,
  started_at: '2026-12-02T08:00:00Z',
  saved_at: '2026-12-02T08:00:00Z',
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

describe('words for an Activity of Integration', () => {
  it('names the evidence kinds and Maple’s formative levels plainly', () => {
    expect(EVIDENCE_LABELS.data_calculations).toBe('Data and calculations');
    expect(EVIDENCE_LABELS.recommended_solution).toBe('Recommended solution');
    expect(LEVEL_LABELS.further_practice).toBe('Further practice recommended');
    expect(LEVEL_LABELS.demonstrating).toBe('Demonstrating competency');
  });
  it('names what a practical records, with what each asks', () => {
    expect(EVIDENCE_LABELS.analysis).toBe('Analysis');
    expect(EVIDENCE_LABELS.conclusion).toBe('Conclusion');
  });
  it('says how and by whom a practical was verified, and nothing before it is', () => {
    expect(verificationLine(null)).toBe('');
    const seen = { method: 'in_person' as const, alternative_used: false, note: '', verified_by: 'Ms Nakato', verified_at: '2026-12-03T09:00:00Z' };
    expect(verificationLine(seen)).toBe('Verified in person by Ms Nakato, 3 Dec 2026');
    expect(verificationLine({ ...seen, method: 'live_lesson', verified_by: '' })).toBe('Verified in a live lesson by your teacher, 3 Dec 2026');
  });

  it('badges where the learner is, and nothing before they start', () => {
    expect(attemptBadge('')).toBeNull();
    expect(attemptBadge('in_progress')).toEqual({ label: 'In progress', tone: 'info' });
    expect(attemptBadge('submitted')).toEqual({ label: 'Handed in', tone: 'accent' });
    expect(attemptBadge('returned')).toEqual({ label: 'Returned for improvement', tone: 'warning' });
    expect(attemptBadge('assessed')).toEqual({ label: 'Assessed', tone: 'good' });
  });

  it('lines up the steps, the due date, whose it is and a closed activity', () => {
    const now = new Date('2026-12-05T08:00:00Z');
    expect(activityLine(summary(), now)).toBe('3 steps');
    expect(activityLine(summary({ steps: 1, due_at: '2026-12-12T15:00:00Z' }), now)).toBe('1 step · Due Sat 12 Dec');
    expect(activityLine(summary({ origin: 'maple' }), now)).toBe('3 steps · Illustrative Maple activity');
    expect(activityLine(summary({ origin: 'maple', outcomes_verified: true }), now)).toBe('3 steps · Maple CBC activity');
    expect(activityLine(summary({ status: 'archived' }), now)).toBe('3 steps · Closed');
  });
});

describe('the activity in the address', () => {
  it('is one of the subject’s, or none', () => {
    const list = [summary({ id: 7 }), summary({ id: 9 })];
    expect(parseActivity('9', list)).toBe(9);
    expect(parseActivity('8', list)).toBeNull();
    expect(parseActivity('7x', list)).toBeNull();
    expect(parseActivity(undefined, list)).toBeNull();
    expect(parseActivity(['7'], list)).toBeNull();
  });
});

describe('the learner’s work', () => {
  it('can change before it is handed in and once it is returned, while the activity is open', () => {
    expect(canChange(activity(), null)).toBe(true);
    expect(canChange(activity(), attempt())).toBe(true);
    expect(canChange(activity(), attempt({ status: 'returned' }))).toBe(true);
    expect(canChange(activity(), attempt({ status: 'submitted' }))).toBe(false);
    expect(canChange(activity(), attempt({ status: 'assessed' }))).toBe(false);
    expect(canChange(activity({ status: 'archived' }), attempt())).toBe(false);
  });

  it('starts a draft from the saved work, with a box for every expected kind of evidence', () => {
    expect(draftOf(activity(), attempt())).toEqual({
      plan: 'Count people first.',
      response: '',
      evidence: { data_calculations: '600 ÷ 40 = 15', recommended_solution: '' },
      views: { '11': 'developing' },
    });
    expect(draftOf(activity(), null)).toEqual(emptyDraft(activity()));
  });

  it('says which evidence is still missing before it can be handed in', () => {
    const draft = draftOf(activity(), attempt());
    expect(missingEvidence(activity(), draft)).toEqual(['recommended_solution']);
    expect(missingEvidence(activity(), { ...draft, evidence: { ...draft.evidence, recommended_solution: '  Share by people ' } })).toEqual([]);
  });

  it('sends only written evidence of the activity’s kinds and views of its criteria', () => {
    const draft = { plan: ' A plan ', response: '', evidence: { data_calculations: ' 15 litres ', recommended_solution: ' ', observations: 'stray' }, views: { '11': 'demonstrating' as const, '99': 'developing' as const } };
    expect(toAttemptInput(activity(), draft)).toEqual({
      plan: 'A plan',
      response: '',
      evidence: { data_calculations: { text: '15 litres' } },
      self_assessment: { '11': 'demonstrating' },
    });
  });
});

describe('the teacher’s assessment as the learner reads it', () => {
  it('pairs each criterion with the teacher’s level, marks and comment, beside the learner’s own view', () => {
    const work = attempt({
      status: 'assessed',
      self_assessment: { '11': 'developing' },
      assessment: {
        outcome: 'assessed',
        feedback: 'A fair plan.',
        assessed_at: '2026-12-04T08:00:00Z',
        assessor_name: 'Ms Nakato',
        corrected: false,
        scores: null,
        basis_scores: [],
        bases: null,
        criteria: [
          { criterion_id: 11, level: 'demonstrating', marks: 8, comment: 'Clear table' },
          { criterion_id: 12, level: 'developing', marks: null, comment: '' },
        ],
      },
    });
    expect(criterionResults(activity(), work)).toEqual([
      { id: 11, name: 'Criterion 11', competency: 'Compares fractions', level: 'Demonstrating competency', marks: '8 / 10', comment: 'Clear table', own: 'Developing' },
      { id: 12, name: 'Criterion 12', competency: '', level: 'Developing', marks: '', comment: '', own: '' },
    ]);
    expect(criterionResults(activity(), attempt())).toEqual([]);
  });
});

describe('the revision a save names', () => {
  it('is the one this device last read, so a save after another device’s is refused and replaces nothing', () => {
    expect(readRevision({ attempt: attempt({ revision: 3 }) })).toEqual({ 'If-Match': '"3"' });
    expect(readRevision({ attempt: attempt({ revision: 0 }) })).toEqual({ 'If-Match': '"0"' });
  });

  it('is left out when this device has not read the work yet', () => {
    expect(readRevision(undefined)).toEqual({});
    expect(readRevision({ attempt: null })).toEqual({});
  });
});

describe('the key a hand-in is sent with', () => {
  it('is the same for every try at the same hand-in, so a retry after a lost answer hands in once', () => {
    expect(handInKey({ attempt: attempt({ id: 3, submissions: 0 }) })).toBe('hand-in-3-1');
    expect(handInKey({ attempt: attempt({ id: 3, submissions: 0 }) })).toBe(handInKey({ attempt: attempt({ id: 3, submissions: 0 }) }));
  });

  it('changes for the next hand-in of returned work, and for another learner’s or activity’s work', () => {
    expect(handInKey({ attempt: attempt({ id: 3, submissions: 1, status: 'returned' }) })).toBe('hand-in-3-2');
    expect(handInKey({ attempt: attempt({ id: 4, submissions: 0 }) })).toBe('hand-in-4-1');
  });

  it('is none before the work has been read', () => {
    expect(handInKey(undefined)).toBeNull();
    expect(handInKey({ attempt: null })).toBeNull();
  });
});
