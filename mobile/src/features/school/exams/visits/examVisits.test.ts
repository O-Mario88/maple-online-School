import { examVisits } from '@/mock/exam-visits';

import { adaptCheckIn, adaptDay, checkRegistration, checkTimes, type RegistrationForm, type VisitTimesForm } from './examVisits';

const { day } = examVisits;
const [first, second] = day.appointments;

test('lists the day’s appointments in East African Time, with how each stands', () => {
  const page = adaptDay(day);
  expect([page.heading, page.date, page.count, page.next, page.previous]).toEqual(['Today’s appointments', 'Mon, 21 Dec 2026', '8 appointments', '2027-02-17', null]);
  expect(page.rows.map((r) => r.time)).toEqual(['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '13:00', '13:30']);
  expect(page.rows.slice(0, 2).map((r) => r.status.label)).toEqual(['In progress', 'Scheduled']);
  expect(adaptDay({ ...day, today: '2026-12-20' }).heading).toBe('Appointments');
  expect(adaptDay({ ...day, appointments: [] })).toMatchObject({ count: 'No appointments', empty: 'No candidate has booked a visit for this day.' });
});

test('draws what was checked of the candidate who is here', () => {
  const c = adaptCheckIn(first);
  expect(c.facts.map((f) => f.value)).toEqual(['External candidate', 'UCE 2027', 'U0422']);
  expect([c.checkedIn, c.identity, c.signature?.at]).toEqual(['Checked in at 09:02', 'Identity matched: Aisha Nakato (EX-27020)', '09:06, 21 Dec 2026']);
  expect(c.originals.map((o) => o.label)).toEqual(['Proof of identity (ID card)', 'Report card (S.3)', 'PLE result slip']);
  expect(c).toMatchObject({ canCheck: true, canVerify: true, slip: true, signer: { name: 'Salma Nakato', relationship: 'Mother' } });
});

test('waits for the candidate before anything else is checked', () => {
  expect(adaptCheckIn(second)).toMatchObject({ checkedIn: '', atVisit: true, canCheck: false, canVerify: false, slip: false, registration: { canUpload: false, canConfirm: false } });
});

test('a grown candidate with no guardian signs for themselves', () => {
  const application = { ...second.application, guardian: {}, guardian_consent: { status: 'none' as const, by: '', at: null, requested_at: null } };
  expect(adaptCheckIn({ ...second, application })).toMatchObject({ self: true, signer: { name: 'David Okello', relationship: 'Candidate' } });
});

test('confirms registration only for a verified candidate with evidence that was checked', () => {
  const evidence = first.visit.evidence;
  const at = (status: typeof first.application.status, state: 'pending' | 'accepted' | 'rejected' | null) =>
    adaptCheckIn({ application: { ...first.application, status }, visit: { ...first.visit, evidence: evidence && state ? { ...evidence, status: state } : null } }).registration;
  expect(at('verification_completed', null)).toMatchObject({ canConfirm: false, why: 'Confirm is disabled until the registration evidence is uploaded and verified.' });
  expect(at('verification_completed', 'pending')).toMatchObject({ canConfirm: false, why: 'Confirm is disabled until the registration evidence is verified.' });
  expect(at('verification_completed', 'rejected').canConfirm).toBe(false);
  expect(at('appointment_scheduled', 'accepted')).toMatchObject({ canConfirm: false, why: 'Confirm is disabled until the candidate is marked verified.' });
  expect(at('official_pending', 'accepted')).toMatchObject({ canConfirm: true, why: '' });
  const done = adaptCheckIn({
    application: { ...first.application, status: 'official_confirmed', official: true, evidence: { kind: 'board_letter', ref: 'UNEB/REG/11427', on: '2026-12-18', confirmed_at: '2026-12-21T07:00:00Z' } },
    visit: first.visit,
  });
  expect(done.registration.done.map((f) => f.value)).toEqual(['The board’s letter', 'UNEB/REG/11427', '18 Dec 2026', 'U0421', 'U0422', '21 Dec 2026, 10:00']);
  expect([done.atVisit, done.canVerify, done.slip]).toEqual([false, false, true]);
});

test('checks the registration form before sending it', () => {
  const form: RegistrationForm = { kind: 'board_letter', ref: ' UNEB/REG/11427 ', on: '2026-12-18', registration: 'u0421', sitting: 'U0422' };
  expect(checkRegistration(form, day.today)).toEqual({ ...form, ref: 'UNEB/REG/11427', registration: 'U0421' });
  expect(checkRegistration({ ...form, ref: '' }, day.today)).toBe('Give the board’s reference on the evidence.');
  expect(checkRegistration({ ...form, on: '2026-12-22' }, day.today)).toBe('Give the date on the evidence, not one to come.');
  expect(checkRegistration({ ...form, on: '2026-02-31' }, day.today)).toBe('Give the date on the evidence, not one to come.');
  expect(checkRegistration({ ...form, sitting: '' }, day.today)).toBe('Give both centre numbers on the evidence.');
});

test('checks a stretch of visit times', () => {
  const form: VisitTimesForm = { day: '2027-01-20', from: '09:00', to: '12:00', minutes: 30, places: '1', location: 'Lakeview', office: '' };
  expect(checkTimes(form)).toMatchObject({ startsAt: '2027-01-20T06:00:00.000Z', endsAt: '2027-01-20T09:00:00.000Z', places: 1, visits: 6 });
  expect(checkTimes({ ...form, to: '9' })).toBe('Give the times as hours and minutes, such as 09:00.');
  expect(checkTimes({ ...form, to: '08:00' })).toBe('The last visit has to end after the first one starts.');
  expect(checkTimes({ ...form, minutes: 45, to: '11:00' })).toBe('Visits of 45 minutes don’t fill that time exactly.');
  expect(checkTimes({ ...form, places: '0' })).toBe('Say how many candidates come at each time.');
  expect(checkTimes({ ...form, location: ' ' })).toBe('Say where candidates come.');
});
