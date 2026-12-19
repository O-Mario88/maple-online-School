import { adaptCandidateStep, candidatePatch, type CandidateStepInput, checkCandidate, monthLabel } from './candidateStep';

const base: CandidateStepInput = {
  id: 27041,
  reference: 'EX-27041',
  status: 'draft',
  learner_name: 'Ruth Nakimuli',
  personal: {},
  academic: {},
  guardian: {},
  guardian_consent: { status: 'none', by: '', at: null, requested_at: null },
};

describe('the Candidate step', () => {
  it("starts from the learner's own name and leaves the rest for them", () => {
    const page = adaptCandidateStep(base);
    expect(page.form.personal.full_name).toBe('Ruth Nakimuli');
    expect(page.form.personal.date_of_birth).toBe('');
    expect(page.editable).toBe(true);
    expect(page.consent.tone).toBe('none');
    expect(page.consent.canAsk).toBe(true);
  });

  it('keeps what the learner saved', () => {
    const page = adaptCandidateStep({
      ...base,
      personal: { full_name: 'Ruth A. Nakimuli', date_of_birth: '2011-03-14', gender: 'female' },
      academic: { enrolled_from: '2024-02', enrolled_to: '' },
      guardian: { name: 'Grace Nakimuli', relationship: 'mother' },
    });
    expect(page.form.personal.full_name).toBe('Ruth A. Nakimuli');
    expect(page.form.personal.gender).toBe('female');
    expect(page.form.academic.enrolled_from).toBe('2024-02');
    expect(page.form.guardian.relationship).toBe('mother');
  });

  it("says when and who consented, in the guardian's words", () => {
    const page = adaptCandidateStep({
      ...base,
      guardian_consent: { status: 'approved', by: 'Grace Nakimuli', at: '2026-12-10T06:24:00Z', requested_at: '2026-12-09T08:00:00Z' },
    });
    expect(page.consent.tone).toBe('good');
    expect(page.consent.title).toBe('Consent received');
    expect(page.consent.line).toMatch(/^Grace Nakimuli approved on 10 Dec 2026, \d{1,2}:24 (AM|PM)\.$/);
    expect(page.consent.canAsk).toBe(false);
  });

  it('can ask again after a decline, but not once the application is sent', () => {
    const declined = { ...base, guardian_consent: { status: 'declined' as const, by: 'Grace Nakimuli', at: '2026-12-10T06:24:00Z', requested_at: null } };
    expect(adaptCandidateStep(declined).consent.canAsk).toBe(true);
    expect(adaptCandidateStep({ ...declined, status: 'submitted' }).consent.canAsk).toBe(false);
    expect(adaptCandidateStep({ ...declined, status: 'submitted' }).editable).toBe(false);
  });

  it('names every required field the learner left empty', () => {
    const page = adaptCandidateStep(base);
    const missing = checkCandidate(page.form);
    expect(missing).toEqual(
      expect.arrayContaining(['personal.date_of_birth', 'personal.gender', 'personal.id_number', 'academic.current_school', 'guardian.name', 'guardian.email']),
    );
    expect(missing).not.toContain('personal.full_name');
    expect(missing).not.toContain('academic.previous_school');
  });

  it('refuses an email that is not an address', () => {
    const page = adaptCandidateStep({ ...base, guardian: { email: 'grace at home' } });
    expect(checkCandidate(page.form)).toContain('guardian.email');
  });

  it('saves the three parts as typed, trimmed', () => {
    const page = adaptCandidateStep({ ...base, guardian: { name: '  Grace Nakimuli ' } });
    const body = candidatePatch(page.form);
    expect(body.guardian.name).toBe('Grace Nakimuli');
    expect(body.personal.full_name).toBe('Ruth Nakimuli');
    expect(Object.keys(body)).toEqual(['personal', 'academic', 'guardian']);
  });

  it('writes a month as the mockup does', () => {
    expect(monthLabel('2024-01')).toBe('Jan 2024');
    expect(monthLabel('')).toBe('Present');
  });
});
