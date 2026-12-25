import { adaptDocumentsStep, type DocumentsStepInput, fileProblem, MAX_DOCUMENT_BYTES, onlyMissing, sizeLabel } from './documentsStep';

const base: DocumentsStepInput = {
  id: 27041,
  reference: 'EX-27041',
  status: 'draft',
  requirement: {
    id: 1,
    version: 1,
    documents: [
      { key: 'identity', label: 'Proof of identity', required: true },
      { key: 'photo', label: 'Passport photo', required: true },
      { key: 'residence', label: 'Proof of residence', required: false },
    ],
  },
  documents: [{ id: 5, key: 'identity', file_name: 'id.pdf', mime_type: 'application/pdf', size_bytes: 1_258_291, status: 'pending', note: '', at: '2026-12-12T07:24:00Z' }],
  guardian: { name: 'Grace Nakimuli', relationship: 'mother' },
  guardian_consent: { status: 'approved', by: 'Grace Nakimuli', at: '2026-12-10T06:24:00Z', requested_at: null },
};

describe('the Documents step', () => {
  it('lists every document the sitting asks for, with the file sent for it', () => {
    const page = adaptDocumentsStep(base);
    expect(page.rows.map((r) => [r.label, r.state])).toEqual([
      ['Proof of identity', 'uploaded'],
      ['Passport photo', 'missing'],
      ['Proof of residence', 'missing'],
    ]);
    expect(page.rows[0].file).toMatchObject({ id: 5, name: 'id.pdf', size: '1.2 MB', image: false });
    expect(page.rows[0].file?.uploaded).toMatch(/^Uploaded 12 Dec 2026, /);
    expect(page.rows[2].status).toBe('Optional · Not uploaded');
  });

  it('holds back only for required documents, and for one the centre sent back', () => {
    expect(adaptDocumentsStep(base).missing).toEqual(['Passport photo']);
    const sentBack = adaptDocumentsStep({
      ...base,
      status: 'info_required',
      documents: [
        { ...base.documents[0], status: 'accepted' },
        { ...base.documents[0], id: 6, key: 'photo', file_name: 'me.jpg', mime_type: 'image/jpeg', status: 'rejected', note: 'Use a plain background.' },
      ],
    });
    expect(sentBack.missing).toEqual(['Passport photo']);
    expect(sentBack.rows[0].state).toBe('verified');
    expect(sentBack.rows[1]).toMatchObject({ state: 'correction', note: 'Use a plain background.', status: 'Uploaded · Correction requested' });
    expect(sentBack.editable).toBe(true);
    expect(adaptDocumentsStep({ ...base, status: 'submitted' }).editable).toBe(false);
  });

  it('names the guardian who approved, and says when nobody has yet', () => {
    expect(adaptDocumentsStep(base).guardian).toMatchObject({ approved: true, title: 'Approved by Guardian', who: 'Grace Nakimuli (Mother)' });
    const none = adaptDocumentsStep({ ...base, guardian_consent: { status: 'none', by: '', at: null, requested_at: null } });
    expect(none.guardian).toMatchObject({ approved: false, canAsk: true });
  });

  it('refuses a file the API would refuse, before sending it', () => {
    expect(fileProblem({ name: 'id.pdf', type: 'application/pdf', size: 400 })).toBe('');
    expect(fileProblem({ name: 'id.docx', type: 'application/msword', size: 400 })).toBe('id.docx isn’t a PDF, JPG or PNG.');
    expect(fileProblem({ name: 'scan.png', type: 'image/png', size: MAX_DOCUMENT_BYTES + 1 })).toBe('scan.png is larger than 10 MB.');
    expect(fileProblem({ name: 'empty.png', type: 'image/png', size: 0 })).toBe('empty.png is empty.');
  });

  it('knows which document a single file is for when only one is still needed', () => {
    expect(onlyMissing(adaptDocumentsStep(base))).toBe('photo');
    expect(onlyMissing(adaptDocumentsStep({ ...base, documents: [] }))).toBeNull();
  });

  it('writes sizes the way people read them', () => {
    expect([sizeLabel(820), sizeLabel(27_482), sizeLabel(2_936_013)]).toEqual(['1 KB', '27 KB', '2.8 MB']);
  });
});
