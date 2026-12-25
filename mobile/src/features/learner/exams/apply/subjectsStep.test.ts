import { adaptSubjectsStep, chooseSubject, clearElectives, historyPatch, type SubjectsStepInput, subjectsSummary } from './subjectsStep';

const input: SubjectsStepInput = {
  application: 27041,
  reference: 'EX-27041',
  exam: 'UCE',
  exam_name: 'Uganda Certificate of Education',
  year: 2027,
  candidate_category: 'private',
  class_name: 'S4',
  editable: true,
  history: { level: 'Lower Secondary (S.3)', year: '2025', result: 'Outstanding' },
  core: [
    { code: 'ENG', name: 'English', group: '', practical: '' },
    { code: 'BIO', name: 'Biology', group: '', practical: 'available' },
  ],
  electives: [
    { code: 'ICT', name: 'Information and Communication Technology', group: 'Practical (pre-vocational)', practical: 'available' },
    { code: 'ENT', name: 'Entrepreneurship', group: 'Practical (pre-vocational)', practical: '' },
    { code: 'FRE', name: 'French', group: 'Languages', practical: '' },
    { code: 'AGR', name: 'Agriculture', group: 'Practical (pre-vocational)', practical: 'unavailable' },
  ],
  min_electives: 1,
  max_electives: 2,
  chosen: ['ENG', 'BIO', 'ICT'],
  problem: '',
};

describe('the Subjects step', () => {
  it('names the examination, the candidate type and the last completed level', () => {
    const page = adaptSubjectsStep(input);
    expect(page.sitting).toBe('UCE 2027');
    expect(page.candidateType).toBe('Private candidate');
    expect(page.examName).toBe('UCE (Uganda Certificate of Education)');
    expect(page.history).toEqual({ level: 'Lower Secondary (S.3)', year: '2025', result: 'Outstanding' });
  });

  it('starts a new application with every compulsory subject taken', () => {
    expect(adaptSubjectsStep({ ...input, chosen: [] }).chosen).toEqual(['ENG', 'BIO']);
  });

  it("keeps an unsent choice, but shows a sent one exactly as it was sent", () => {
    expect(adaptSubjectsStep({ ...input, editable: false, chosen: ['ENG'] }).chosen).toEqual(['ENG']);
  });

  it('says how many electives to take', () => {
    expect(adaptSubjectsStep(input).electivesLead).toBe('Select at least 1 and at most 2 elective subjects.');
    expect(adaptSubjectsStep({ ...input, min_electives: 0, max_electives: 2 }).electivesLead).toBe('Select up to 2 elective subjects.');
    expect(adaptSubjectsStep({ ...input, min_electives: 1, max_electives: 1 }).electivesLead).toBe('Select 1 elective subject.');
  });

  it('takes and leaves an elective, never a compulsory subject', () => {
    const page = adaptSubjectsStep(input);
    expect(chooseSubject(page, page.chosen, 'FRE')).toEqual(['ENG', 'BIO', 'ICT', 'FRE']);
    expect(chooseSubject(page, page.chosen, 'ICT')).toEqual(['ENG', 'BIO']);
    expect(chooseSubject(page, page.chosen, 'ENG')).toEqual(page.chosen);
    expect(clearElectives(page, page.chosen)).toEqual(['ENG', 'BIO']);
  });

  it("doesn't take a subject whose practical the centre can't run, but lets one go", () => {
    const page = adaptSubjectsStep(input);
    expect(chooseSubject(page, page.chosen, 'AGR')).toEqual(page.chosen);
    expect(chooseSubject(page, ['ENG', 'BIO', 'AGR'], 'AGR')).toEqual(['ENG', 'BIO']);
  });

  it('is eligible when every rule is met', () => {
    const page = adaptSubjectsStep(input);
    const sum = subjectsSummary(page, page.chosen);
    expect(sum.core.map((x) => x.code)).toEqual(['ENG', 'BIO']);
    expect(sum.electives.map((x) => x.code)).toEqual(['ICT']);
    expect(sum.total).toBe(3);
    expect(sum.eligible).toBe(true);
    expect(sum.checks).toEqual([
      { ok: true, text: 'UCE 2027 is open to private candidates.' },
      { ok: true, text: 'Core subjects selected: 2 / 2.' },
      { ok: true, text: 'Elective subjects within allowed range: 1 (1 – 2).' },
      { ok: true, text: 'Practical arrangements are available for all practical subjects.' },
    ]);
  });

  it('says nothing of practicals while the centre has not said which it runs', () => {
    const page = adaptSubjectsStep({ ...input, core: input.core.map((x) => ({ ...x, practical: '' as const })), electives: input.electives.map((x) => ({ ...x, practical: '' as const })) });
    const sum = subjectsSummary(page, ['ENG', 'BIO', 'ICT']);
    expect(sum.eligible).toBe(true);
    expect(sum.checks.some((c) => c.text.includes('ractical'))).toBe(false);
  });

  it('says which rule a choice breaks', () => {
    const page = adaptSubjectsStep(input);
    const many = subjectsSummary(page, ['ENG', 'BIO', 'ICT', 'ENT', 'FRE']);
    expect(many.eligible).toBe(false);
    expect(many.checks[2]).toEqual({ ok: false, text: 'Elective subjects outside the allowed range: 3 (1 – 2).' });
    expect(many.reason).toBe('Take 2 elective subjects at most: leave out 1.');
    expect(subjectsSummary(page, ['ENG', 'BIO']).reason).toBe('Take at least 1 elective subject.');
    const lab = subjectsSummary(page, ['ENG', 'BIO', 'AGR']);
    expect(lab.checks[3]).toEqual({ ok: false, text: "Your centre can't run the practical for Agriculture." });
    expect(lab.eligible).toBe(false);
  });

  it('leaves the electives out where the examination sets its subjects', () => {
    const page = adaptSubjectsStep({ ...input, exam: 'PLE', electives: [], min_electives: 0, max_electives: 0, chosen: ['ENG', 'BIO'] });
    expect(page.electives).toEqual([]);
    const sum = subjectsSummary(page, page.chosen);
    expect(sum.eligible).toBe(true);
    expect(sum.checks).toHaveLength(3);
  });

  it('saves the academic history as the API keeps it', () => {
    expect(historyPatch({ level: ' Lower Secondary (S.3) ', year: '2025', result: '' })).toEqual({
      completed_level: 'Lower Secondary (S.3)',
      completed_year: '2025',
      completed_result: '',
    });
  });
});
