import { hubTutor, rescueSession, subjectIcon, walletShillings } from './from-api';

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

describe('the wallet', () => {
  it('is whole shillings', () => {
    expect(walletShillings({ balance_minor: 42000, currency: 'UGX', entries: [] })).toBe(42000);
  });
});
