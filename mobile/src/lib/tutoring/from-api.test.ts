import { type ApiBooking, hubTutor, onSchedule, paidSessionStatus, rescueSession, subjectIcon, walletShillings } from './from-api';

const apiTutor = {
  id: 41,
  name: 'Ms. Achieng',
  subject: 'Mathematics',
  short: 'Math',
  levels: 'Primary – O-Level',
  price_minor: 8000,
  currency: 'UGX',
  minutes: 15,
  rating: 4.9,
  reviews: 320,
  photo_url: '/api/v1/media/abc/?exp=1&sig=x',
};

describe('tutors from the API', () => {
  it('keeps the card fields and points the photo at the API', () => {
    const t = hubTutor(apiTutor, 'http://localhost:8088');
    expect(t).toMatchObject({ id: '41', name: 'Ms. Achieng', subject: 'Mathematics', short: 'Math', rating: 4.9, reviews: 320, levels: 'Primary – O-Level', priceUGX: 8000, icon: 'math' });
    expect(t.photo).toEqual({ uri: 'http://localhost:8088/api/v1/media/abc/?exp=1&sig=x' });
  });

  it('leaves the photo out when the tutor has none', () => {
    expect(hubTutor({ ...apiTutor, photo_url: null }, 'http://x').photo).toBeNull();
  });

  it('draws each subject with its icon, and anything else as a question', () => {
    expect(['Mathematics', 'Science', 'English', 'ICT', 'Biology', 'History'].map(subjectIcon)).toEqual(['math', 'science', 'english', 'ict', 'science', 'qa']);
  });
});

describe('a booked rescue on the schedule', () => {
  it('sits on its Kampala day and time and opens the tutor room', () => {
    const s = rescueSession({
      id: 7,
      learner: 1,
      learner_name: 'Amani',
      tutor: 41,
      tutor_name: 'Ms. Achieng',
      subject: 'Mathematics',
      starts_at: '2026-11-07T06:20:00Z',
      ends_at: '2026-11-07T06:35:00Z',
      minutes: 15,
      price_minor: 8000,
      currency: 'UGX',
      status: 'booked',
      meeting_link: 'https://meet.google.com/abc-defg-hij',
      payer: 0,
    });
    expect(s).toEqual({
      id: 'rescue-7',
      day: '2026-11-07',
      start: '09:20',
      end: '09:35',
      kind: 'tutor',
      title: 'Homework Rescue: Mathematics',
      short: 'Rescue: Mathematics',
      teacher: 'Ms. Achieng',
      context: 'Instant Tutor • 15 min',
      icon: 'math',
      link: 'https://meet.google.com/abc-defg-hij',
    });
  });
});

describe('a session a parent booked', () => {
  const booking = (extra: Partial<ApiBooking>): ApiBooking => ({
    id: 9, learner: 1, learner_name: 'Amani', tutor: 41, tutor_name: 'Ms. Kimani', subject: 'Mathematics',
    starts_at: '2026-11-07T13:00:00Z', ends_at: '2026-11-07T13:50:00Z', minutes: 50, price_minor: 25000, currency: 'UGX',
    status: 'booked', meeting_link: 'https://meet.google.com/abc-defg-hij', payer: 3, ...extra,
  });

  it('reads as tutoring booked by their parent, not a rescue', () => {
    expect(rescueSession(onSchedule([booking({})])[0])).toMatchObject({ title: 'Tutoring: Mathematics', short: 'Tutoring: Mathematics', context: 'Booked by your parent • 50 min' });
  });

  it('tells the parent where it stands', () => {
    expect(paidSessionStatus(booking({ status: 'requested', starts_at: null, ends_at: null }))).toBe('Waiting for Ms. Kimani to set a time');
    expect(paidSessionStatus(booking({ status: 'cancelled' }))).toBe('Ms. Kimani couldn’t take it · refunded in full');
    expect(paidSessionStatus(booking({ status: 'done' }))).toBe('Done');
    expect(paidSessionStatus(booking({ status: 'booked' }))).toMatch(/^Booked for /);
  });

  it('is on the schedule once the tutor sets its time, never before, and never when cancelled', () => {
    const waiting = booking({ id: 1, status: 'requested', starts_at: null, ends_at: null });
    const cancelled = booking({ id: 2, status: 'cancelled' });
    expect(onSchedule([waiting, booking({ id: 3 }), cancelled]).map((b) => b.id)).toEqual([3]);
  });
});

describe('the wallet', () => {
  it('is whole shillings', () => {
    expect(walletShillings({ balance_minor: 42000, currency: 'UGX', entries: [] })).toBe(42000);
  });
});
