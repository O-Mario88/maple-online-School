import { examCentre } from '@/mock/exam-centre';

import { adaptExamCentre, realDay, visitTime, wholeNumber } from './examCentre';

test('draws the sitting, its rooms and what they come to', () => {
  const page = adaptExamCentre(examCentre);
  expect(page.badge).toBe('U0421 · Verified');
  expect(page.window).toBe('May 2027');
  expect(page.deadline).toBe('Sun, 28 Feb 2027');
  expect(page.sitting).toBe('Mon, 10 May – Fri, 28 May 2027');
  expect(page.rooms.map((r) => r.value)).toEqual(['30', '40', '1,200']);
  // Each candidate's board fee, one inspection and one annex.
  expect(page.charges.total).toEqual({ label: 'Total (est. for 1,200 candidates)', amount: '264,250,000' });
  expect(page.charges.own).toBe('20,000');
});

test('lists an inspection for the main centre and each annex, then the meeting, in East African Time', () => {
  const page = adaptExamCentre(examCentre);
  expect(page.visits.map((v) => [v.label, v.when])).toEqual([
    ['Inspection (main centre)', 'Tue, 12 Jan 2027 · 10:00 AM'],
    ['Annex inspection (U0422)', 'Wed, 13 Jan 2027 · 10:00 AM'],
    ['Verification meeting', 'Fri, 15 Jan 2027 · 2:00 PM'],
  ]);
  expect(adaptExamCentre({ ...examCentre, visits: [] }).visits[0].when).toBe('');
  expect(visitTime('2027-01-12', '10:00')).toBe('2027-01-12T07:00:00.000Z');
});

test('can be sent once nothing is missing and Maple is not already checking it', () => {
  expect(adaptExamCentre(examCentre).ready).toMatchObject({ canSend: true, title: 'Ready for verification' });
  expect(adaptExamCentre({ ...examCentre, missing: ['Upload the document: Seating plan.'] }).ready).toMatchObject({ canSend: false, title: 'Not ready yet', line: 'Upload the document: Seating plan.' });
  const sent = { note: '', submitted_at: '2026-12-21T09:00:00Z', decided_at: null };
  expect(adaptExamCentre({ ...examCentre, submission: { ...sent, status: 'submitted' } }).ready).toMatchObject({ canSend: false, title: 'With Maple for verification' });
  expect(adaptExamCentre({ ...examCentre, submission: { ...sent, status: 'returned', note: 'The seating plan is for another hall.' } }).ready).toMatchObject({ canSend: true, title: 'Maple asked for a correction', line: 'The seating plan is for another hall.' });
});

test('never calls a file or a venue verified before Maple has checked it', () => {
  const [first, ...others] = examCentre.documents;
  const [main, annex] = examCentre.venues;
  const page = adaptExamCentre({
    ...examCentre,
    centre: { ...examCentre.centre!, verified: false },
    documents: [{ ...first, file: { ...first.file!, status: 'pending' } }, { ...others[0], file: null }],
    venues: [main, { ...annex, verified: false }],
  });
  expect(page.badge).toBe('U0421 · Not verified yet');
  expect(page.documents.map((d) => d.status.label)).toEqual(['Uploaded', 'Not uploaded']);
  expect(page.venues[1].status).toBe('With Maple');
  expect(page.ready.line).toBe('All required details are complete. Maple checks the documents next.');
});

test('says so when the board has no sitting to set up', () => {
  const page = adaptExamCentre({ ...examCentre, exam: 'UACE', year: 0, window: null, fees: null, offer: null, venues: [], documents: [], visits: [] });
  expect(page.open).toBe(false);
  expect(page.window).toBe('');
});

test('reads what is typed and picked', () => {
  expect([wholeNumber('1,200'), wholeNumber('0'), wholeNumber('12.5'), wholeNumber('')]).toEqual([1200, 0, null, null]);
  expect([realDay('2027-02-28'), realDay('2027-02-31'), realDay('')]).toEqual([true, false, false]);
});
