import { campSession, hubCamp } from './from-api';

const base = {
  id: 3,
  slug: 'uce-maths-exam-prep',
  title: 'UCE Mathematics Exam Prep',
  subject: 'Mathematics',
  host_name: 'Ms. Achieng',
  certificate: true,
  price_minor: 25000,
  currency: 'UGX',
  starts_on: '2026-09-28',
  ends_on: '2026-11-08',
  total: 12,
  done: 8,
  status: 'ongoing' as const,
  enrolled: true,
};

describe('bootcamps from the API', () => {
  it('shows an ongoing bootcamp with its progress', () => {
    expect(hubCamp(base)).toEqual({ id: '3', title: 'UCE Mathematics Exam Prep', status: 'Ongoing', done: 8, total: 12, icon: 'math', slug: 'uce-maths-exam-prep' });
  });

  it('shows one not started with its first day and what it includes', () => {
    expect(hubCamp({ ...base, status: 'upcoming', done: 0, starts_on: '2026-11-02', subject: 'Science' })).toEqual({
      id: '3',
      title: 'UCE Mathematics Exam Prep',
      starts: 'Starts 2 Nov 2026',
      meta: '12 sessions • With certificates',
      icon: 'science',
      slug: 'uce-maths-exam-prep',
    });
    expect(hubCamp({ ...base, status: 'upcoming', total: 1, certificate: false }).meta).toBe('1 session');
  });

  it('shows a finished one as completed', () => {
    expect(hubCamp({ ...base, status: 'completed', done: 12 })).toMatchObject({ status: 'Completed', done: 12, total: 12 });
  });
});

describe('a bootcamp session on the schedule', () => {
  const session = {
    id: 90,
    bootcamp: 3,
    bootcamp_title: 'UCE Mathematics Exam Prep',
    subject: 'Mathematics',
    position: 8,
    title: 'Session 8',
    short: 'Maths Exam Prep',
    detail: '',
    host_name: 'Ms. Achieng',
    starts_at: '2026-10-19T13:00:00Z',
    ends_at: '2026-10-19T14:00:00Z',
    attended: true,
    replay_url: 'https://videos.example/8',
  };

  it('sits on its Kampala day with the bootcamp in its title', () => {
    expect(campSession(session)).toEqual({
      id: 'camp-90',
      sessionId: 90,
      campId: '3',
      day: '2026-10-19',
      start: '16:00',
      end: '17:00',
      kind: 'bootcamp',
      title: 'UCE Mathematics Exam Prep: Session 8',
      short: 'Maths Exam Prep',
      teacher: 'Ms. Achieng',
      context: 'Enrolled Bootcamp',
      icon: 'math',
      attended: true,
      recording: true,
      replayUrl: 'https://videos.example/8',
    });
  });

  it('names a one-session bootcamp once, under the line its host gave the session', () => {
    const lab = { ...session, bootcamp_title: 'S3 Chemistry · Acids, Bases & Salts Lab', title: 'S3 Chemistry · Acids, Bases & Salts Lab', short: 'S3 Chemistry Practical', detail: 'S3 CBC Double Period (80 min)' };
    expect(campSession(lab)).toMatchObject({ title: 'S3 Chemistry · Acids, Bases & Salts Lab', short: 'S3 Chemistry Practical', context: 'S3 CBC Double Period (80 min)' });
  });

  it('has no recording until the replay is up', () => {
    expect(campSession({ ...session, replay_url: null, attended: false })).toMatchObject({ recording: false, attended: false, replayUrl: null });
  });
});
