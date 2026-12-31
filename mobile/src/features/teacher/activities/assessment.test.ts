import { assessmentProblems, emptyAssessment, setBasisScore, setCriterion, setScore, toAssessmentInput, type RubricCriterion } from './assessment';

const criteria: RubricCriterion[] = [
  { id: 11, position: 1, name: 'Works out the shares', competency_id: null, competency: '', evidence: '', descriptors: { further_practice: 'a', developing: 'b', demonstrating: 'c' }, max_marks: 10, second_part: false, part: '', aspect: '' as const },
  { id: 12, position: 2, name: 'Explains a fair plan', competency_id: 5, competency: 'Uses fractions', evidence: '', descriptors: { further_practice: 'a', developing: 'b', demonstrating: 'c' }, max_marks: null, second_part: false, part: '', aspect: '' as const },
];

describe('assessing an Activity of Integration', () => {
  it('starts with no level, marks or comment for each criterion', () => {
    expect(emptyAssessment(criteria)).toEqual({
      feedback: '',
      criteria: { 11: { level: null, marks: '', comment: '' }, 12: { level: null, marks: '', comment: '' } },
      verification: { method: null, alternativeUsed: false, note: '' },
      scores: { relevance: null, accuracy: null, coherence: null, excellence: null },
      basisScores: [],
    });
    expect(emptyAssessment(criteria, 3).basisScores).toEqual([null, null, null]);
  });

  it('changes one criterion without touching the others', () => {
    const before = emptyAssessment(criteria);
    const after = setCriterion(before, 11, { level: 'developing' });
    expect(after.criteria[11]).toEqual({ level: 'developing', marks: '', comment: '' });
    expect(after.criteria[12]).toBe(before.criteria[12]);
    expect(before.criteria[11].level).toBeNull();
  });

  it('needs a level for every criterion and marks within each one’s range', () => {
    let d = emptyAssessment(criteria);
    expect(assessmentProblems(d, criteria, 'assessed', true)).toEqual(['Choose a level for “Works out the shares”.', 'Choose a level for “Explains a fair plan”.']);
    d = setCriterion(setCriterion(d, 11, { level: 'demonstrating', marks: '11' }), 12, { level: 'developing' });
    expect(assessmentProblems(d, criteria, 'assessed', true)).toEqual(['Marks for “Works out the shares” run from 0 to 10.']);
    d = setCriterion(d, 11, { marks: '9' });
    expect(assessmentProblems(d, criteria, 'assessed', true)).toEqual([]);
  });

  it('returns work for improvement only with words, and only where the activity allows it', () => {
    let d = setCriterion(setCriterion(emptyAssessment(criteria), 11, { level: 'developing' }), 12, { level: 'developing' });
    expect(assessmentProblems(d, criteria, 'returned', true)).toEqual(['Say what the learner should improve.']);
    expect(assessmentProblems(d, criteria, 'returned', false)).toEqual(['This activity doesn’t let learners improve and resubmit.']);
    d = { ...d, feedback: 'Show your working.' };
    expect(assessmentProblems(d, criteria, 'returned', true)).toEqual([]);
  });

  it('sends a result for every criterion, with marks only where it has them', () => {
    const d = {
      ...setCriterion(setCriterion(emptyAssessment(criteria), 11, { level: 'demonstrating', marks: ' 9 ', comment: ' Right. ' }), 12, { level: 'developing', marks: '3' }),
      feedback: ' Well done. ',
    };
    expect(toAssessmentInput(d, criteria, 'assessed')).toEqual({
      outcome: 'assessed',
      feedback: 'Well done.',
      criteria: [
        { criterion_id: 11, level: 'demonstrating', marks: 9, comment: 'Right.' },
        { criterion_id: 12, level: 'developing', marks: null, comment: '' },
      ],
      verification: null,
      scores: null,
      basis_scores: [],
    });
    expect(toAssessmentInput(setCriterion(d, 11, { marks: '' }), criteria, 'assessed').criteria[0].marks).toBeNull();
  });

  it('needs all four grid scores to mark work on NCDC’s grid assessed, and all or none to return it', () => {
    const levelled = setCriterion(setCriterion(emptyAssessment(criteria), 11, { level: 'developing' }), 12, { level: 'developing' });
    expect(assessmentProblems(levelled, criteria, 'assessed', true, false, true)).toEqual(['Score relevance, accuracy, coherence and excellence.']);
    const some = setScore(levelled, 'relevance', 3);
    expect(assessmentProblems({ ...some, feedback: 'Redo the table.' }, criteria, 'returned', true, false, true)).toEqual(['Give all four scores, or none.']);
    expect(assessmentProblems({ ...levelled, feedback: 'Redo the table.' }, criteria, 'returned', true, false, true)).toEqual([]);
    const scored = setScore(setScore(setScore(some, 'accuracy', 2), 'coherence', 2), 'excellence', 0);
    expect(assessmentProblems(scored, criteria, 'assessed', true, false, true)).toEqual([]);
    expect(toAssessmentInput(scored, criteria, 'assessed').scores).toEqual({ relevance: 3, accuracy: 2, coherence: 2, excellence: 0 });
    expect(some.scores.accuracy).toBeNull();
    expect(levelled.scores.relevance).toBeNull();
  });

  it('needs a score for every basis of assessment to mark work assessed, and all or none to return it', () => {
    const levelled = setCriterion(setCriterion(emptyAssessment(criteria, 3), 11, { level: 'developing' }), 12, { level: 'developing' });
    expect(assessmentProblems(levelled, criteria, 'assessed', true, false, false, 3)).toEqual(['Score every basis of assessment.']);
    const some = setBasisScore(levelled, 0, 4);
    expect(assessmentProblems({ ...some, feedback: 'Link the ideas.' }, criteria, 'returned', true, false, false, 3)).toEqual(['Score every basis, or none.']);
    expect(assessmentProblems({ ...levelled, feedback: 'Link the ideas.' }, criteria, 'returned', true, false, false, 3)).toEqual([]);
    const scored = setBasisScore(setBasisScore(some, 1, 3), 2, 2);
    expect(assessmentProblems(scored, criteria, 'assessed', true, false, false, 3)).toEqual([]);
    expect(toAssessmentInput(scored, criteria, 'assessed').basis_scores).toEqual([4, 3, 2]);
    expect(toAssessmentInput(some, criteria, 'returned').basis_scores).toEqual([]);
    expect(levelled.basisScores[0]).toBeNull();
  });
});
