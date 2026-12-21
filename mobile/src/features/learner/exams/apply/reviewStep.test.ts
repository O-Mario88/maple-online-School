import { examRegistration as sample } from '@/mock/exam-registration';

import { adaptReviewStep } from './reviewStep';

describe('the Review step', () => {
  const input = sample.reviewStep;

  it('gathers what every earlier step saved', () => {
    const page = adaptReviewStep(input);
    expect(page.sitting).toBe('Uganda Certificate of Education (UCE) 2027');
    expect(page.candidate).toContainEqual({ label: 'Date of birth', value: '14 Mar 2011' });
    expect(page.candidate).toContainEqual({ label: 'Candidate type', value: 'Private candidate' });
    expect(page.subjects).toHaveLength(9);
    expect(page.subjects[0]).toEqual({ code: 'BIO', name: 'Biology' });
    expect(page.documents.map((d) => d.state)).toEqual(['uploaded', 'uploaded', 'uploaded', 'uploaded']);
    expect(page.guardian).toContainEqual({ label: 'Relationship', value: 'Mother' });
    expect(page.consent.granted).toBe(true);
    expect(page.centre).toContainEqual({ label: 'Sitting centre', value: 'Lakeview Annex', note: 'Centre No. U0422' });
    expect(page.fees.total).toBe('UGX 240,000');
    expect(page.problems).toEqual([]);
  });

  it('says which step still needs something, so the learner can open it', () => {
    const page = adaptReviewStep({
      ...input,
      application: { ...input.application, documents: [], guardian_consent: { status: 'requested', by: '', at: null, requested_at: '2026-12-09T08:00:00Z' } },
      subjects: { ...input.subjects, problem: 'Take at least 1 elective subject.' },
    });
    expect(page.problems.map((p) => p.step)).toEqual(['subjects', 'documents', 'candidate']);
    expect(page.consent).toEqual({ granted: false, text: 'Waiting for your guardian' });
  });

  it('is only for reading once the application is with the centre', () => {
    expect(adaptReviewStep({ ...input, application: { ...input.application, status: 'submitted' } }).editable).toBe(false);
  });
});
