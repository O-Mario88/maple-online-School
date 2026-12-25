import { sessionAction } from '@/lib/live-hub';
import type { LiveSession } from '@/lib/lessons/live';

import { HUB_COPY, NOW_ART, SUBJECT_ART, TEACHER_ART } from './hub';
import { type ApiOpenClass, type ApiOpenTutoring, hubFromApi } from './hub-from-api';

const thumbs = { math: 1, english: 2, science: 3, general: 4 };
const NOW = new Date('2026-10-21T06:20:00Z'); // 09:20 in Kampala

const live = (id: number, start: string | null, extra: Partial<LiveSession> = {}): LiveSession =>
  ({
    id,
    meeting_link: `https://meet.google.com/aaa-bbbb-${id}`,
    replay_url: null,
    provider: 'google_meet',
    scheduled_start: start,
    duration_minutes: 45,
    capacity: 40,
    enrolled_count: 30,
    status: 'scheduled',
    artifact_sync_status: 'none',
    lesson: id,
    title: 'Fractions and Decimals',
    short_title: '',
    hostName: 'Ms. Achieng',
    subject: 'Mathematics',
    level: 'S3',
    period: null,
    ...extra,
  }) as LiveSession;

const input = {
  now: NOW,
  apiBase: 'http://api',
  thumbs,
  hero: 9,
  live: [
    live(1, '2026-10-21T06:00:00Z'),
    live(2, '2026-10-20T07:00:00Z', { title: 'Poetry and Imagery', subject: 'English', hostName: 'Mr. Okello', replay_url: 'https://videos.example/2' }),
    live(3, '2026-10-22T08:00:00Z', { title: 'Cells and Tissues', subject: 'Biology' }),
    live(4, null),
    live(5, '2026-10-21T12:00:00Z', { status: 'cancelled' }),
  ],
  campSessions: [],
  camps: [],
  tutors: [],
  bookings: [],
  credits: { balance_ugx: 42000, pending_ugx: 0, topped_up_30_days_ugx: 42000, balance_cap_ugx: 500000, topup_cap_30_days_ugx: 1000000, topups: [] },
  openClasses: [],
  openTutoring: [],
  reminders: [],
};

describe('the classes hub from the API', () => {
  const hub = hubFromApi(input);

  it("is today on Kampala's clock", () => {
    expect(hub.now).toEqual({ day: '2026-10-21', time: '09:20' });
    expect(hub.walletUGX).toBe(42000);
    expect(hub.hero).toBe(9);
    expect(hub.nowIcon).toBe(NOW_ART);
  });

  it('is over when its teacher ends it, and then plays its recording', () => {
    const running = hubFromApi({ ...input, live: [live(1, '2026-10-21T06:00:00Z')] });
    expect([running.sessions[0].end, running.liveClasses.map((c) => c.id)]).toEqual(['09:45', ['live-1']]);
    const ended = hubFromApi({ ...input, live: [live(1, '2026-10-21T06:00:00Z', { ended_at: '2026-10-21T06:15:00Z', replay_url: '/api/v1/live-sessions/recordings/a.mp4' })] });
    expect(ended.liveClasses).toEqual([]);
    expect(ended.sessions[0]).toMatchObject({ end: '09:15', recording: true, replayUrl: 'http://api/api/v1/live-sessions/recordings/a.mp4' });
    expect(sessionAction(ended.sessions[0], ended.now)).toBe('ended');
    // Ended late: the timetable still says when it was over.
    expect(hubFromApi({ ...input, live: [live(1, '2026-10-21T04:00:00Z', { ended_at: '2026-10-21T05:30:00Z' })] }).sessions[0].end).toBe('07:45');
  });

  it("has no wallet for someone without Study Credits, such as a teacher", () => {
    expect(hubFromApi({ ...input, credits: null }).walletUGX).toBe(0);
  });

  it('puts school classes on the schedule, leaving out unscheduled and cancelled ones', () => {
    expect(hub.sessions.map((s) => s.id)).toEqual(['live-2', 'live-1', 'live-3']);
    expect(hub.sessions[1]).toEqual({
      id: 'live-1',
      day: '2026-10-21',
      start: '09:00',
      end: '09:45',
      kind: 'school',
      title: 'S3 Mathematics · Fractions and Decimals',
      short: 'S3 Mathematics · Fractions and Decimals',
      teacher: 'Ms. Achieng',
      context: 'School Class',
      icon: 'math',
      recording: false,
      replayUrl: null,
      liveId: 1,
      remindItem: 'live:1',
    });
    // The room link comes from joining at the time (T-03), never from the schedule.
    expect(hub.sessions[0]).not.toHaveProperty('link');
    expect(hub.sessions[0]).toMatchObject({ recording: true, replayUrl: 'https://videos.example/2', icon: 'english' });
  });

  it("shows live and coming classes as cards with the subject's picture", () => {
    expect(hub.liveClasses.map((c) => c.id)).toEqual(['live-1', 'live-3']);
    expect(hub.liveClasses[0]).toMatchObject({ subject: 'S3 Mathematics', title: 'Fractions and Decimals', start: '09:00', end: '09:45', thumb: 1, face: TEACHER_ART });
    expect(hub.liveClasses[1].thumb).toBe(3);
  });

  it("names a school class's lesson period and the learner's timetable, as the design does", () => {
    const timetabled = hubFromApi({
      ...input,
      curriculum: { name: 'Uganda CBC', grade: 'S3' },
      live: [live(1, '2026-10-21T05:40:00Z', { period: 2, duration_minutes: 40 }), live(3, '2026-10-22T12:05:00Z', { period: null })],
    });
    expect(timetabled.sessions.map((s) => s.context)).toEqual(['S3 CBC · Period 2 (40 min)', 'School Class']);
    expect(timetabled).toMatchObject({
      title: 'Live Classes & CBC Timetable',
      sub: 'Senior 3 Uganda CBC 40-minute lesson periods, practical double periods, bootcamps and 1-on-1 tutors.',
      phoneSub: 'S3 CBC 40-min lesson periods and 1-on-1 tutors.',
    });
  });

  it('keeps the general title when no class is on a lesson period', () => {
    expect(hubFromApi({ ...input, curriculum: { name: 'Uganda CBC', grade: 'S3' } })).toMatchObject(HUB_COPY);
    expect(hub).toMatchObject(HUB_COPY);
  });

  it('draws tutors without a photo as their subject', () => {
    const t = { id: 5, name: 'Mr. Mugisha', subject: 'ICT', short: 'ICT', levels: 'O-Level – A-Level', price_minor: 10000, currency: 'UGX', minutes: 20, rating: 4.7, reviews: 156, photo_url: null };
    const withTutor = hubFromApi({ ...input, tutors: [t] });
    expect(withTutor.tutors[0]).toMatchObject({ id: '5', photo: SUBJECT_ART.ict, priceUGX: 10000 });
    expect(withTutor.sessionMinutes).toBe(20);
    expect(hub.sessionMinutes).toBe(15);
  });

  it('adds bootcamp sessions and rescues to the schedule, and bootcamps with their art', () => {
    const withMore = hubFromApi({
      ...input,
      live: [],
      campSessions: [
        { id: 7, bootcamp: 3, bootcamp_title: 'UCE Mathematics Exam Prep', subject: 'Mathematics', position: 8, title: 'Session 8', short: 'Maths Exam Prep', detail: '', host_name: 'Ms. Achieng', starts_at: '2026-10-19T13:00:00Z', ends_at: '2026-10-19T14:00:00Z', attended: true, replay_url: null },
      ],
      bookings: [
        { id: 4, learner: 1, learner_name: 'A', tutor: 5, tutor_name: 'Mr. Okello', subject: 'Science', starts_at: '2026-10-21T06:10:00Z', ends_at: '2026-10-21T06:25:00Z', minutes: 15, price_minor: 8000, currency: 'UGX', status: 'cancelled', kind: 'rescue', meeting_link: 'x', payer: 0 },
        { id: 6, learner: 1, learner_name: 'A', tutor: 5, tutor_name: 'Mr. Okello', subject: 'Science', starts_at: '2026-10-21T06:15:00Z', ends_at: '2026-10-21T06:30:00Z', minutes: 15, price_minor: 8000, currency: 'UGX', status: 'booked', kind: 'rescue', meeting_link: 'https://meet.google.com/x', payer: 0 },
      ],
      camps: [{ id: 3, slug: 'uce', title: 'UCE Mathematics Exam Prep', subject: 'Mathematics', host_name: 'Ms. Achieng', certificate: true, price_minor: 0, currency: 'UGX', starts_on: '2026-09-28', ends_on: '2026-11-08', total: 12, done: 8, status: 'ongoing', enrolled: true }],
    });
    expect(withMore.sessions.map((s) => s.id)).toEqual(['camp-7', 'rescue-6']);
    expect(withMore.sessions[0]).toMatchObject({ kind: 'bootcamp', sessionId: 7, attended: true });
    expect(withMore.bootcamps[0]).toMatchObject({ id: '3', status: 'Ongoing', done: 8, icon: SUBJECT_ART.math });
  });

  it("lists the learner's furthest ongoing bootcamp, then the next one they could join", () => {
    const camp = { slug: 's', subject: 'Science', host_name: 'H', certificate: true, price_minor: 25000, currency: 'UGX', ends_on: '2026-12-01', total: 12 };
    const camps = [
      { ...camp, id: 1, title: 'One-off', starts_on: '2026-10-21', done: 0, status: 'ongoing' as const, enrolled: true, total: 1 },
      { ...camp, id: 2, title: 'Later', starts_on: '2026-12-01', done: 0, status: 'upcoming' as const, enrolled: false },
      { ...camp, id: 3, title: 'Maths', starts_on: '2026-09-01', done: 8, status: 'ongoing' as const, enrolled: true },
      { ...camp, id: 4, title: 'Practical', starts_on: '2026-11-02', done: 0, status: 'upcoming' as const, enrolled: false },
      { ...camp, id: 5, title: 'Over', starts_on: '2026-01-01', done: 12, status: 'completed' as const, enrolled: true },
      { ...camp, id: 6, title: 'Not mine', starts_on: '2026-09-01', done: 4, status: 'ongoing' as const, enrolled: false },
    ];
    expect(hubFromApi({ ...input, camps }).bootcamps.map((b) => b.title)).toEqual(['Maths', 'Practical']);
  });

  it('lists a bootcamp the learner booked that has not started yet before ones they could join', () => {
    const camp = { slug: 's', subject: 'Mathematics', host_name: 'H', certificate: true, price_minor: 40000, currency: 'UGX', ends_on: '2026-12-05', total: 1, done: 0 };
    const camps = [
      { ...camp, id: 1, title: 'Maths', starts_on: '2026-09-01', done: 8, total: 12, status: 'ongoing' as const, enrolled: true },
      { ...camp, id: 2, title: 'English', starts_on: '2026-12-12', status: 'upcoming' as const, enrolled: false },
      { ...camp, id: 3, title: 'P7 Revision', starts_on: '2026-12-05', status: 'upcoming' as const, enrolled: true },
    ];
    expect(hubFromApi({ ...input, camps }).bootcamps.map((b) => b.title)).toEqual(['Maths', 'P7 Revision']);
    expect(hubFromApi({ ...input, camps: camps.slice(1) }).bootcamps.map((b) => b.title)).toEqual(['P7 Revision', 'English']);
  });
});

describe('short names on a phone', () => {
  it('uses the short name a lesson, an open class or a bootcamp session was given', () => {
    const hub = hubFromApi({
      ...input,
      live: [live(1, '2026-10-21T06:00:00Z', { short_title: 'S3 Maths · Fractions' })],
      openClasses: [
        {
          id: 7, title: 'S3 AoI & Topic Q&A: Ask a Teacher', short_title: 'CBC Topic Q&A', subject: 'General', kind: 'help', host: null,
          host_name: 'Multiple Teachers', photo_url: null, domain: null, starts_at: '2026-10-21T13:00:00Z', ends_at: '2026-10-21T13:40:00Z',
          saved: true, board: '', level: '', class_photo_url: null, learners: 0, watching: 0,
        },
      ],
    });
    expect(hub.sessions.find((x) => x.id === 'live-1')?.short).toBe('S3 Maths · Fractions');
    expect(hub.sessions.find((x) => x.id === 'open-7')?.short).toBe('CBC Topic Q&A');
  });
});

describe('open classes on the hub', () => {
  const open = (id: number, start: string, extra: Partial<ApiOpenClass> = {}): ApiOpenClass => ({
    id,
    title: `Open ${id}`,
    short_title: '',
    subject: 'Mathematics',
    kind: 'class',
    host: 9,
    host_name: 'Ms. Achieng',
    photo_url: '/api/v1/media/f/?sig=1',
    domain: 'skills',
    starts_at: start,
    ends_at: new Date(new Date(start).getTime() + 45 * 60_000).toISOString(),
    saved: false,
    board: '',
    level: '',
    class_photo_url: null,
    learners: 0,
    watching: 0,
    ...extra,
  });
  // Wednesday 21 Oct 2026, 09:20 in Kampala.
  const classes = [
    open(1, '2026-10-21T06:00:00Z'), // 09:00 today, live
    open(2, '2026-10-21T08:00:00Z', { subject: 'English' }),
    open(3, '2026-10-21T12:00:00Z', { subject: 'Science', domain: 'knowledge' }),
    open(4, '2026-10-22T07:00:00Z', { subject: 'Exam Tips', domain: 'values', host: null, host_name: 'Mr. Tumusiime', photo_url: null }),
    open(5, '2026-10-22T13:00:00Z', { subject: 'ICT' }), // Thu 16:00: this week
    open(6, '2026-10-23T12:00:00Z', { kind: 'help', title: 'Past Paper Walkthrough', saved: true }), // Fri, added
    open(7, '2026-10-21T13:00:00Z', { kind: 'help', title: 'Q&A Session', saved: true, host: null, host_name: 'Multiple Teachers' }), // today, added
    open(8, '2026-10-20T13:00:00Z', { kind: 'help', title: 'Over' }), // yesterday
    open(9, '2026-10-29T13:00:00Z', { title: 'Over a week away' }),
    open(10, '2026-10-27T13:00:00Z', { subject: 'English', title: 'Within seven days' }),
  ];
  const hub = hubFromApi({ ...input, openClasses: classes, reminders: ['open:3', 'live:3'] });

  it("puts the open classes at the learner's own level first, with the class's own picture", () => {
    const elsewhere = open(20, '2026-10-21T06:10:00Z', { level: 'Year 10', board: 'IGCSE', class_photo_url: '/api/v1/site/assets/home/a.jpg' });
    const mine = open(21, '2026-10-21T08:30:00Z', { level: 'S3', subject: 'S3 Mathematics', class_photo_url: '/api/v1/site/assets/livehub/c.png' });
    const ours = hubFromApi({ ...input, openClasses: [elsewhere, mine], reminders: [] });
    expect(ours.liveClasses.map((c) => c.id).slice(0, 2)).toEqual(['open-21', 'open-20']);
    expect(ours.liveClasses[0].thumb).toEqual({ uri: 'http://api/api/v1/site/assets/livehub/c.png' });
  });

  it("shows the next open classes as cards, with the host's photo and the learning domain", () => {
    expect(hub.liveClasses.map((c) => c.id)).toEqual(['open-1', 'open-2', 'open-3', 'open-4']);
    expect(hub.liveClasses[0]).toMatchObject({ subject: 'Mathematics', title: 'Open 1', domain: 'skills', face: { uri: 'http://api/api/v1/media/f/?sig=1' }, openId: 1, remindItem: 'open:1' });
    expect(hub.liveClasses[3]).toMatchObject({ face: TEACHER_ART, domain: 'values', teacher: 'Mr. Tumusiime' });
  });

  it('offers the next seven days, after today, to add to the calendar', () => {
    expect(hub.thisWeek.map((x) => x.id)).toEqual(['open-5', 'open-6', 'open-10']);
    expect(hub.thisWeek[1]).toMatchObject({ kind: 'tutor', title: 'Past Paper Walkthrough', teacher: 'Ms. Achieng', day: '2026-10-23', start: '15:00', openId: 6 });
    expect(hub.added).toEqual(['open-6']);
  });

  it('puts other added classes on the schedule', () => {
    const qa = hub.sessions.find((x) => x.id === 'open-7');
    expect(qa).toMatchObject({ kind: 'tutor', teacher: 'Multiple Teachers', context: 'Live Session', remindItem: 'open:7' });
    expect(hub.sessions.some((x) => x.id === 'open-6')).toBe(false);
  });

  it('knows which reminders are set', () => {
    expect([...(hub.reminded ?? [])].sort()).toEqual(['live-3', 'open-3']);
    expect(hub.sessions.find((x) => x.id === 'live-3')?.remindItem).toBe('live:3');
  });

  it('tops the cards up with school live classes when there are few open ones', () => {
    const few = hubFromApi({ ...input, openClasses: [open(2, '2026-10-21T08:00:00Z')] });
    expect(few.liveClasses.map((c) => c.id)).toEqual(['open-2', 'live-1', 'live-3']);
  });
});

describe('tutoring a teacher opened', () => {
  // Wednesday 21 Oct 2026, 09:20 in Kampala.
  const offer = (id: number, start: string, extra: Partial<ApiOpenTutoring> = {}): ApiOpenTutoring => ({
    id, title: `Clinic ${id}`, mode: 'group', subject: 'Mathematics', tutor: 9, tutor_name: 'Ms. Achieng', photo_url: '/api/v1/media/f/?sig=1',
    starts_at: start, ends_at: new Date(new Date(start).getTime() + 60 * 60_000).toISOString(), minutes: 60, price_minor: 15000,
    currency: 'UGX', seats_left: 3, recommended: false, ...extra,
  });

  it('is offered in Upcoming This Week with its price and seats, to enrol in', () => {
    const hub = hubFromApi({ ...input, openTutoring: [offer(1, '2026-10-22T13:00:00Z', { recommended: true })] });
    expect(hub.thisWeek).toHaveLength(1);
    expect(hub.thisWeek[0]).toMatchObject({
      id: 'offer-1', title: 'Clinic 1', teacher: 'Ms. Achieng', day: '2026-10-22', start: '16:00', kind: 'tutor', icon: 'math',
      context: 'Group tutoring • 3 seats left',
      offer: { tutor: 9, mode: 'group', startsAt: '2026-10-22T13:00:00Z', priceUGX: 15000, minutes: 60, recommended: true, photo: { uri: 'http://api/api/v1/media/f/?sig=1' } },
    });
    expect(hub.offers?.map((x) => x.id)).toEqual(['offer-1']);
  });

  it('takes a few this week, the recommended ones before the rest, and keeps every one for the tutoring tab', () => {
    const rest = [1, 2, 3, 4].map((id) => offer(id, `2026-10-2${id + 1}T08:00:00Z`));
    const hub = hubFromApi({ ...input, openTutoring: [offer(9, '2026-10-27T08:00:00Z', { recommended: true }), ...rest, offer(10, '2026-10-31T08:00:00Z')] });
    expect(hub.thisWeek.map((x) => x.id)).toEqual(['offer-1', 'offer-2', 'offer-9']);
    expect(hub.offers).toHaveLength(6);
  });
});
