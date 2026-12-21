import { whenLabel } from '../exams/apply/candidateStep';
import { adaptMyApplications, listed, type MyApplicationsInput } from './myApplications';

type ExamInput = MyApplicationsInput['exams'][number];

const DUE = '2027-01-15T14:00:00Z';
const documents = [
  { id: 1, key: 'identity', file_name: 'id.jpg', mime_type: 'image/jpeg', size_bytes: 2048, status: 'accepted' as const, note: '', at: '2026-12-14T07:24:00Z' },
  { id: 2, key: 'photo', file_name: 'photo.jpg', mime_type: 'image/jpeg', size_bytes: 2048, status: 'rejected' as const, note: 'The background is not plain.', at: '2026-12-14T07:29:00Z' },
];

function exam(over: Partial<ExamInput> = {}): ExamInput {
  return {
    id: 27058,
    reference: 'EX-27058',
    learner_name: 'Asha Namutebi',
    school_name: 'Lakeview International School',
    exam: 'UCE',
    year: 2027,
    status: 'returned',
    draft_step: 'review',
    next_action: 'Correct your application, then submit again.',
    official: false,
    requirement: {
      id: 1,
      version: 1,
      registration_closes_on: '2027-02-28',
      exams_start_on: '2027-05-10',
      documents: [
        { key: 'identity', label: 'Proof of identity (ID card)', required: true },
        { key: 'photo', label: 'Recent passport photo', required: true },
      ],
    },
    documents,
    missing_documents: ['Recent passport photo'],
    guardian: {},
    guardian_consent: { status: 'approved', by: 'Mary Namutebi', at: '2026-12-13T07:00:00Z', requested_at: null },
    school_note: '',
    correction_due_at: DUE,
    submitted_at: '2026-12-14T12:08:00Z',
    updated_at: '2026-12-18T07:24:00Z',
    ...over,
  };
}

const events = [
  { from: null, to: 'draft', note: 'Application started.', at: '2026-12-12T07:00:00Z', by: 'learner' as const },
  { from: 'draft', to: 'submitted', note: 'Declared the information true and correct.', at: '2026-12-14T12:08:00Z', by: 'learner' as const },
  { from: 'submitted', to: 'under_review', note: '', at: '2026-12-16T06:32:00Z', by: 'school' as const },
  { from: 'under_review', to: 'returned', note: 'We found one item to correct.', at: '2026-12-18T07:24:00Z', by: 'school' as const },
];

const page = (over: Partial<ExamInput> = {}, timeline = events) => adaptMyApplications({ exams: [exam(over)], admissions: [], timelines: { 27058: timeline } });

describe('My applications', () => {
  it('shows what the school asked to correct, by when, and only the file it sent back', () => {
    const d = page().exams[0].detail;
    expect(d.steps.map((s) => [s.label, s.state])).toEqual([
      ['Application submitted', 'done'],
      ['Under review', 'done'],
      ['Correction required', 'current'],
      ['Officially registered', 'next'],
    ]);
    expect(d.message).toEqual({ text: 'We found one item to correct.', from: 'Lakeview International School', at: whenLabel('2026-12-18T07:24:00Z') });
    expect(d.documents.map((x) => [x.key, x.state])).toEqual([['photo', 'correction']]);
    expect(d.deadlines).toEqual([
      { label: 'Correction deadline', value: whenLabel(DUE), on: true },
      { label: 'Final registration deadline', value: '28 Feb 2027', on: false },
      { label: 'Exam date (UCE)', value: '10 May 2027', on: false },
    ]);
    expect(d.next).toEqual({ action: 'resubmit', text: 'Replace the recent passport photo, then resubmit your application by ', due: whenLabel(DUE) });
    expect(d.held).toBe('Replace the recent passport photo first.');
    expect(d.badge).toBe('Not officially registered yet');
    expect(d.canWithdraw).toBe(true);
  });

  it('lets it go again once every file is replaced, and shows them all', () => {
    const d = page({ documents: documents.map((x) => ({ ...x, status: 'pending' as const })), missing_documents: [], correction_due_at: null }).exams[0].detail;
    expect(d.held).toBe('');
    expect(d.next).toEqual({ action: 'resubmit', text: 'Check what the school asked for, then resubmit your application.', due: '' });
    expect(d.documents).toHaveLength(2);
    expect(d.deadlines.map((x) => x.label)).toEqual(['Final registration deadline', 'Exam date (UCE)']);
  });

  it('starts the review again when it is sent again, without the old dates or message', () => {
    const again = [...events, { from: 'returned', to: 'submitted', note: 'Declared the information true and correct.', at: '2026-12-21T05:57:00Z', by: 'learner' as const }];
    const d = page({ status: 'submitted', submitted_at: '2026-12-21T05:57:00Z', correction_due_at: null, missing_documents: [] }, again).exams[0].detail;
    expect(d.steps.map((s) => [s.label, s.at, s.state])).toEqual([
      ['Application submitted', whenLabel('2026-12-21T05:57:00Z'), 'current'],
      ['Under review', '', 'next'],
      ['School’s decision', '', 'next'],
      ['Officially registered', '', 'next'],
    ]);
    expect(d.message).toBeNull();
  });

  it('shows no review for an application withdrawn before one', () => {
    const early = [...events.slice(0, 2), { from: 'submitted', to: 'withdrawn', note: '', at: '2026-12-15T07:00:00Z', by: 'learner' as const }];
    expect(page({ status: 'withdrawn' }, early).exams[0].detail.steps.map((s) => s.label)).toEqual(['Application submitted', 'Withdrawn']);
  });

  it('keeps acceptance apart from official registration', () => {
    const accepted = page({ status: 'accepted', next_action: 'Book a time to take your original documents to the school.' }).exams[0].detail;
    expect(accepted.badge).toBe('Not officially registered yet');
    expect(accepted.steps.map((s) => s.state)).toEqual(['done', 'done', 'current', 'next']);
    expect(accepted.next.action).toBe('visit');
    expect(page({ status: 'appointment_missed' }).exams[0].detail.next.action).toBe('visit');
    expect(page({ status: 'appointment_scheduled' }).exams[0].detail.next.action).toBe('pass');
    expect(page({ status: 'verification_completed' }).exams[0].detail.next.action).toBe('none');
    const official = page({ status: 'official_confirmed', official: true }).exams[0].detail;
    expect(official.next.action).toBe('confirmation');
    expect(official.badge).toBe('Officially registered');
    expect(official.steps.every((s) => s.state === 'done')).toBe(true);
    expect(official.canWithdraw).toBe(false);
  });

  it('opens a draft where the learner left it, and ends a closed application', () => {
    const draft = page({ status: 'draft', submitted_at: null, draft_step: 'documents' }, events.slice(0, 1)).exams[0].detail;
    expect(draft.next.action).toBe('continue');
    expect(draft.step).toBe('documents');
    expect(draft.steps.map((s) => s.state)).toEqual(['current', 'next', 'next', 'next']);
    const gone = page({ status: 'withdrawn' }).exams[0];
    expect(gone.closed).toBe(true);
    expect(gone.detail.canWithdraw).toBe(false);
    expect(gone.detail.steps.map((s) => s.label)).toEqual(['Application submitted', 'Under review', 'Withdrawn']);
  });

  it('lists admission applications with the school’s answer', () => {
    const { admissions } = adaptMyApplications({
      exams: [],
      timelines: {},
      admissions: [
        { id: 7, school: 9, school_name: 'Greenhill Academy', status: 'started', started_at: '2026-12-10T07:00:00Z', submitted_at: null },
        { id: 8, school: 4, school_name: 'Kigezi Hills College', status: 'admitted', started_at: '2026-12-01T07:00:00Z', submitted_at: '2026-12-02T07:00:00Z' },
      ],
    });
    expect(admissions.map((a) => [a.number, a.status, a.action])).toEqual([
      ['AD-00007', 'Not sent yet', 'Continue application'],
      ['AD-00008', 'Place offered', ''],
    ]);
  });

  it('filters by status and sorts by the last change', () => {
    const rows = adaptMyApplications({
      exams: [exam(), exam({ id: 26987, reference: 'EX-26987', status: 'withdrawn', updated_at: '2026-12-10T07:00:00Z' })],
      admissions: [],
      timelines: {},
    }).exams;
    expect(listed(rows, 'All statuses', 'oldest').map((r) => r.id)).toEqual([26987, 27058]);
    expect(listed(rows, 'Withdrawn', 'newest').map((r) => r.id)).toEqual([26987]);
  });
});
