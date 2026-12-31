import type { components } from '@/lib/api/schema';

import { registerChange, registerFromApi, sessionLabel } from './attendance-data';

type ClassRegister = components['schemas']['ClassRegister'];
type Row = components['schemas']['ClassRegisterRow'];

const row = (over: Partial<Row>): Row => ({
  id: 1,
  name: 'Amina K.',
  cohort: 'Term 3 Cohort A',
  avatar_url: '',
  status: 'present_engaged',
  auto_status: 'present_engaged',
  engagement_pct: 92,
  joined_at: '2026-10-29T06:59:00Z',
  left_at: '2026-10-29T08:00:00Z',
  minutes: 61,
  reason_code: '',
  notes: '',
  set_by: '',
  set_at: null,
  ...over,
});

const register = (students: Row[]): ClassRegister => ({
  session: {
    lesson: 9,
    id: 10,
    course: 'O-Level Mathematics',
    topic: 'Quadratic Equations – Solving by Factorization',
    cover_url: '/api/v1/site/images/register/builder-thumb.jpg',
    starts_at: '2026-10-29T07:00:00Z',
    ends_at: '2026-10-29T08:00:00Z',
    status: 'completed',
    recording: {
      url: 'https://recordings.example.test/l.mp4',
      seconds: 3600,
      poster_url: '/api/v1/site/images/register/live.jpg',
      chapters: [
        { starts_at_seconds: 0, seconds: 135, title: 'Introduction' },
        { starts_at_seconds: 3010, seconds: 590, title: 'Practice Questions & Q&A' },
      ],
    },
  },
  students,
  counts: { total: 28, present: 24, engaged: 18, partial: 4, absent: 2, late: 1, excused: 1 },
  reason_codes: ['Technical Issue', 'Power Outage'],
});

describe('registerFromApi', () => {
  it('draws the class in East Africa Time, whatever the phone’s zone', () => {
    const r = registerFromApi(register([row({})]), 'http://api.test');
    expect(r.dateLabel).toBe('Thu, 29 Oct 2026');
    expect(r.timeLabel).toBe('10:00 AM – 11:00 AM');
    expect(r.course).toBe('O-Level Mathematics');
    expect(r.courseThumb).toEqual({ uri: 'http://api.test/api/v1/site/images/register/builder-thumb.jpg' });
    expect(r.completed).toBe(true);
  });

  it('gives one time for a class ended in the minute it started', () => {
    const page = register([row({})]);
    const short = { ...page, session: { ...page.session!, ends_at: '2026-10-29T07:00:20Z' } };
    expect(registerFromApi(short, '').timeLabel).toBe('10:00 AM');
  });

  it('says a class its teacher ended is over, and completed only with its recording', () => {
    const page = register([row({})]);
    const running = { ...page, session: { ...page.session!, status: 'scheduled' as const } };
    const label = (api: ClassRegister, now: string) => sessionLabel(registerFromApi(api, '', new Date(now)));
    expect(label(running, '2026-10-29T07:59:00Z')).toBe('Session In Progress');
    expect(label(running, '2026-10-29T08:00:00Z')).toBe('Session Ended');
    expect(label(page, '2026-10-29T08:00:00Z')).toBe('Session Completed');
  });

  it('labels the tiles with their share of the class, as the design does', () => {
    const r = registerFromApi(register([row({})]), '');
    expect(r.kpis.map((k) => [k.id, k.value, k.label])).toEqual([
      ['total', '28', 'Total Students'],
      ['present', '24', 'Present (86%)'],
      ['engaged', '18', 'Engaged (64%)'],
      ['partial', '4', 'Partial (14%)'],
      ['absent', '2', 'Absent (7%)'],
      ['late', '1', 'Late (4%)'],
      ['excused', '1', 'Excused (4%)'],
    ]);
  });

  it('shows each learner as the register row the design draws', () => {
    const r = registerFromApi(
      register([
        row({ avatar_url: '/api/v1/media/a/' }),
        row({ id: 4, name: 'James T.', status: 'partial', auto_status: 'partial', engagement_pct: 34, joined_at: '2026-10-29T07:22:00Z', minutes: 38, reason_code: 'Technical Issue', notes: 'Lost internet' }),
        row({ id: 8, name: 'David M.', status: 'absent', auto_status: 'absent', engagement_pct: null, joined_at: null, left_at: null, minutes: 0 }),
        row({ id: 9, name: 'Esther W.', status: 'excused', auto_status: 'absent', engagement_pct: null, joined_at: null, left_at: null, minutes: 0 }),
      ]),
      'http://api.test',
    );
    const [amina, james, david, esther] = r.students;
    expect(amina).toMatchObject({ id: '1', studentId: 1, num: 1, status: 'Present Engaged', engagementLevel: 'High', engagementPct: 92, joinTime: '09:59', leaveTime: '11:00', duration: '1h 01m', photo: { uri: 'http://api.test/api/v1/media/a/' } });
    expect(james).toMatchObject({ num: 2, status: 'Partial', engagementLevel: 'Low', joinTime: '10:22', duration: '38m', reasonCode: 'Technical Issue', overrideNotes: 'Lost internet' });
    expect(david).toMatchObject({ status: 'Absent', engagementLevel: 'None', engagementPct: null, joinTime: '—', leaveTime: '—', duration: '0m', photo: undefined });
    expect(esther.status).toBe('Excused');
    expect(r.total).toBe(4);
  });

  it('lists the recording’s chapters with where each starts and how long it runs', () => {
    const r = registerFromApi(register([]), 'http://api.test');
    expect(r.chapters).toEqual([
      { id: 'ch-0', timestamp: '00:00', startsAt: 0, title: 'Introduction', duration: '2:15', thumb: { uri: 'http://api.test/api/v1/site/images/register/live.jpg' } },
      { id: 'ch-1', timestamp: '50:10', startsAt: 3010, title: 'Practice Questions & Q&A', duration: '9:50', thumb: { uri: 'http://api.test/api/v1/site/images/register/live.jpg' } },
    ]);
    expect(r.recordingUrl).toBe('https://recordings.example.test/l.mp4');
    expect(r.recordingLength).toBe('1:00:00');
    expect(r.reasonCodes).toEqual(['Technical Issue', 'Power Outage']);
  });
});

describe('registerChange', () => {
  it('sends a row’s status by its key, with its reason and notes', () => {
    expect(registerChange({ studentId: 9, status: 'Excused', reasonCode: 'Medical Excuse', overrideNotes: ' Letter ' })).toEqual({
      student: 9,
      status: 'excused',
      reason_code: 'Medical Excuse',
      notes: 'Letter',
    });
    expect(registerChange({ studentId: 2, status: 'Late' })).toEqual({ student: 2, status: 'late', reason_code: '', notes: '' });
  });
});

describe('the sample recording', () => {
  const { attendanceRegister } = jest.requireActual('@/mock/teacher-attendance');
  const seconds = (stamp: string) => stamp.split(':').reduce((n, part) => n * 60 + Number(part), 0);

  it('gives each chapter, but the last, the length up to the next one, as the real page works it out', () => {
    const chapters: { timestamp: string; duration: string }[] = attendanceRegister.chapters;
    chapters.slice(0, -1).forEach((c, i) => {
      expect(seconds(c.duration)).toBe(seconds(chapters[i + 1].timestamp) - seconds(c.timestamp));
    });
  });
});
