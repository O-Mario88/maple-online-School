import { submitStep, uploadsClosed, uploadedLabel, verificationFromApi } from './verification-data';

const profile = { name: 'Sarah N.', username: '@sarahn', roleTitle: 'Mathematics Teacher & Online Tutor', avatar: undefined };

function doc(kind: 'government_id' | 'academic' | 'teaching_license' | 'other', uploadedAt: string) {
  return { id: kind, kind, file_name: `${kind}.pdf`, content_type: 'application/pdf' as const, size: 10, uploaded_at: uploadedAt, url: '/x' };
}

function app(over: Record<string, unknown> = {}) {
  return {
    user: 1,
    full_name: 'Sarah N.',
    email: 'teacher@example.com',
    status: 'draft',
    answers: {},
    documents: [],
    photo_url: null,
    missing: ['your phone number'],
    submitted_at: null,
    decided_at: null,
    decline_reason: '',
    ...over,
  } as never;
}

describe('verificationFromApi', () => {
  it('shows each uploaded document kind as a done step with when it was uploaded', () => {
    const at = new Date(2026, 9, 2, 10, 24).toISOString();
    const v = verificationFromApi(app({ documents: [doc('government_id', at)] }), profile);

    expect(v.uploaded).toEqual({ id: true, degree: false, teaching: false });
    expect(v.kyc.statusItems.map((s) => [s.title, s.subtitle, s.done])).toEqual([
      ['Identity Verification', 'Document uploaded • 2 Oct 2026, 10:24 AM', true],
      ['Academic Qualifications', 'Not submitted', false],
      ['Teaching Credentials', 'Not submitted', false],
      ['Review & Approval', 'Pending submission', false],
    ]);
    expect(v.badge).toBe('Unverified');
    expect(v.progress).toBe('In Progress');
    expect(v.kyc.name).toBe('Sarah N.');
    expect(v.kyc.username).toBe('@sarahn');
  });

  it('uses the newest upload of a kind', () => {
    const early = new Date(2026, 9, 2, 10, 24).toISOString();
    const late = new Date(2026, 9, 5, 15, 5).toISOString();
    const v = verificationFromApi(app({ documents: [doc('academic', early), doc('academic', late)] }), profile);
    expect(v.kyc.statusItems[1].subtitle).toBe('Document uploaded • 5 Oct 2026, 3:05 PM');
  });

  it('has not started when nothing is uploaded', () => {
    expect(verificationFromApi(app(), profile).progress).toBe('Not Started');
  });

  it('follows the review', () => {
    const submitted = verificationFromApi(app({ status: 'submitted', missing: [] }), profile);
    expect(submitted.progress).toBe('Under Review');
    expect(submitted.kyc.statusItems[3]).toMatchObject({ subtitle: 'Our team is reviewing your documents', done: false });

    const approved = verificationFromApi(app({ status: 'approved', missing: [], decided_at: new Date(2026, 9, 9, 9, 0).toISOString() }), profile);
    expect(approved.badge).toBe('Verified');
    expect(approved.progress).toBe('Approved');
    expect(approved.kyc.statusItems[3]).toMatchObject({ subtitle: 'Approved • 9 Oct 2026, 9:00 AM', done: true });

    const declined = verificationFromApi(app({ status: 'declined', decline_reason: 'The ID photo is blurred.' }), profile);
    expect(declined.progress).toBe('Declined');
    expect(declined.kyc.statusItems[3].subtitle).toBe('Declined: The ID photo is blurred.');
  });

  it('falls back to the application photo and a plain title when there is no storefront', () => {
    const v = verificationFromApi(app({ photo_url: '/api/v1/media/abc/' }), { name: '', username: '', roleTitle: '', avatar: undefined }, 'http://api.test');
    expect(v.kyc.avatar).toEqual({ uri: 'http://api.test/api/v1/media/abc/' });
    expect(v.kyc.name).toBe('Sarah N.');
    expect(v.kyc.roleTitle).toBe('Teacher');
  });
});

describe('uploadedLabel', () => {
  it('writes the date and time the way the design does', () => {
    expect(uploadedLabel(new Date(2026, 11, 14, 0, 5).toISOString())).toBe('14 Dec 2026, 12:05 AM');
  });
});

describe('submitStep', () => {
  const view = (over: Record<string, unknown>) => verificationFromApi(app(over), profile);

  it('asks for the confirmation first', () => {
    expect(submitStep(view({}), false)).toEqual({ message: 'Confirm the documents are genuine and yours before you submit.', openApplication: false });
  });

  it('sends a teacher with things still missing to their application, naming them', () => {
    const step = submitStep(view({ missing: ['your phone number', 'a short bio', 'an academic certificate', 'your gender'] }), true);
    expect(step).toEqual({
      message: 'Before you submit, add your phone number, a short bio, an academic certificate and 1 more.',
      openApplication: true,
    });
  });

  it("sends a complete application to its last step, where Maple's terms are accepted", () => {
    expect(submitStep(view({ missing: [] }), true)).toEqual({
      message: "Your documents are ready. Accept Maple's terms to submit them.",
      openApplication: true,
    });
  });

  it('says where a sent application stands', () => {
    expect(submitStep(view({ status: 'submitted', missing: [] }), true).openApplication).toBe(false);
    expect(submitStep(view({ status: 'approved', missing: [] }), true).message).toBe("You're a Verified Educator.");
  });
});

it('closes the upload boxes once the documents are with Maple, and says what to do instead', () => {
  expect(uploadsClosed('draft')).toBeNull();
  expect(uploadsClosed('declined')).toBeNull();
  expect(uploadsClosed('submitted')).toMatch(/with our team/);
  expect(uploadsClosed('approved')).toMatch(/approved your documents\. Contact support/);
});
