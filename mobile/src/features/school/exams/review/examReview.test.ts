import { examReview } from '@/mock/exam-review';

import { adaptCandidate, adaptQueue, checkCorrection, pageNumbers } from './examReview';

const { queue } = examReview;
const [first, , third] = queue.results;

test('draws the queue a page at a time, in East African Time', () => {
  const page = adaptQueue(queue, { category: 'private', queue: 'pending' });
  expect(page.title).toBe('UCE external candidate review queue');
  expect(page.subtitle).toBe('Review and verify UCE (S.4) external candidate registration applications for the 2027 national examinations.');
  expect([page.heading, page.inQueue, page.range, page.pages]).toEqual(['External candidate review queue (UCE 2027)', '24 in queue', 'Showing 1–10 of 24 candidates', 3]);
  expect(page.rows[0]).toMatchObject({ reference: 'EX-27042', name: 'Brian Mukasa', status: { label: 'Pending review' }, submitted: '14 Dec 2026, 11:03' });
  expect(page.rows[2].status.label).toBe('Needs correction');
});

test('says when no one is waiting, or the examination has no sitting yet', () => {
  expect(adaptQueue({ ...queue, count: 0, results: [] }, { category: 'private', queue: 'accepted' })).toMatchObject({ inQueue: '0 in this list', range: '', pages: 1, empty: 'No candidates in this list.' });
  expect(adaptQueue({ ...queue, exam: 'UACE', year: 0, count: 0, results: [] }, { category: 'private', queue: 'pending' }).empty).toBe('Maple has no UACE sitting open yet.');
});

test('lists the form, each document asked for and the consent, with what the school can open', () => {
  const c = adaptCandidate(third, queue);
  expect(c.documents.map((d) => [d.label, d.status.label, d.kind])).toEqual([
    ['Registration form (UCE 2027)', 'Provided', 'form'],
    ['Proof of identity (ID card)', 'Needs replacing', 'file'],
    ['Report card (S.3)', 'Provided', 'file'],
    ['Recent passport photo', 'Provided', 'file'],
    ['PLE result slip', 'Provided', 'file'],
    ['Guardian consent (external candidate)', 'Provided', 'consent'],
  ]);
  expect(c.consent).toEqual({ guardian: 'Charles Okello (Father)', state: 'Provided', date: '13 Dec 2026' });
  expect(c.form.subjects).toContain('Mathematics');
  const unsent = adaptCandidate({ ...first, documents: [] }, queue);
  expect(unsent.documents[1]).toMatchObject({ file: null, status: { label: 'Not sent' } });
});

test('offers a decision only while one can be made, and says what happens otherwise', () => {
  expect(adaptCandidate(first, queue)).toMatchObject({ canCorrect: true, canInvite: true, next: '' });
  expect(adaptCandidate(third, queue)).toMatchObject({ canCorrect: false, canInvite: false, next: 'Sent back on 16 Dec 2026. The candidate has until 15 Jan 2027, 17:00 to send it again.' });
  expect(adaptCandidate({ ...first, status: 'waitlisted' }, queue)).toMatchObject({ canCorrect: false, canInvite: true });
  expect(adaptCandidate({ ...first, status: 'accepted' }, queue)).toMatchObject({ canInvite: false, status: { label: 'Invited' } });
  // A document sent back earlier has to be replaced before the candidate can be invited.
  expect(adaptCandidate({ ...first, missing_documents: ['PLE result slip'] }, queue)).toMatchObject({ canCorrect: true, canInvite: false, next: 'Request a correction first: PLE result slip.' });
});

test('a correction needs words, and its date must be on the calendar', () => {
  expect(checkCorrection({ note: ' ', documents: [], due: '' })).toBe('Say what the candidate has to correct.');
  expect(checkCorrection({ note: 'Too dark', documents: [1], due: '2027-02-31' })).toBe('Choose a date on the calendar.');
  expect(checkCorrection({ note: ' Too dark ', documents: [1], due: '2027-01-15' })).toEqual({ note: 'Too dark', documents: [1], due: '2027-01-15' });
});

test('keeps the page numbers few however long the queue is', () => {
  expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
  expect(pageNumbers(1, 120)).toEqual([1, 2, 3, 4, 5]);
  expect(pageNumbers(60, 120)).toEqual([58, 59, 60, 61, 62]);
  expect(pageNumbers(120, 120)).toEqual([116, 117, 118, 119, 120]);
});
