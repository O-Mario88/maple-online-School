import { type ApiTeacherHome, fromISODate, teacherDashboardFromApi, toISODate } from './dashboard';

const NOW = new Date('2026-10-26T06:35:00Z'); // 09:35 EAT

const sampleApi: ApiTeacherHome = {
  date: '2026-10-26',
  week: 4,
  weeks: 13,
  independent: true,
  first_class_id: 14,
  next_class: {
    id: 10,
    source: 'open_class',
    subject: 'O-Level Mathematics',
    topic: 'Quadratic Equations – Solving by Factorization',
    starts_at: '2026-10-26T07:00:00Z',
    duration_minutes: 60,
    enrolled: 24,
    meeting_link: 'https://meet.maple.test/math',
    thumb: '/api/v1/site/assets/teacher-home/teacher-home-live.jpg',
  },
  ungraded: { count: 12, overdue: 3 },
  struggling: 5,
  unread_messages: 8,
  pending_tutoring: 1,
  tomorrow_lesson: {
    title: 'Photosynthesis',
    subject: 'O-Level Science',
    starts_at: '2026-10-27T07:00:00Z',
  },
  earnings: {
    currency: 'UGX',
    week_minor: 860_000,
    change_pct: 12,
    month_minor: 1_680_000,
    all_time_minor: 4_950_000,
    days: [
      { day: 'Mon', amount_minor: 150_000 },
      { day: 'Tue', amount_minor: 120_000 },
      { day: 'Wed', amount_minor: 180_000 },
      { day: 'Thu', amount_minor: 220_000 },
      { day: 'Fri', amount_minor: 190_000 },
      { day: 'Sat', amount_minor: 0 },
      { day: 'Sun', amount_minor: 0 },
    ],
  },
  flagged: [
    {
      student_id: 201,
      class_id: 14,
      name: 'Emmanuel K.',
      course: 'O-Level Mathematics',
      score: 42,
      reason: '3 assignments not handed in',
      level: 'high',
      intervened_today: false,
      photo: '/api/v1/site/assets/teacher-home/teacher-home-emmanuel.png',
    },
  ],
  schedule: [
    {
      id: 'open_class:10',
      source: 'open_class',
      title: 'Quadratic Equations',
      subject: 'O-Level Mathematics',
      kind: 'Live class',
      starts_at: '2026-10-26T07:00:00Z',
      duration_minutes: 60,
      now: true,
    },
    {
      id: 'tutoring:2',
      source: 'tutoring',
      title: 'Homework Help Session',
      subject: 'Homework Help Session',
      kind: '1-on-1 Tutoring',
      starts_at: '2026-10-26T08:30:00Z',
      duration_minutes: 60,
      now: false,
    },
  ],
};

describe('teacherDashboardFromApi', () => {
  it("offers the design's four Quick Actions: Create Assignment, Send Message, Open Resources and View Analytics", () => {
    const d = teacherDashboardFromApi(sampleApi, 'Sarah', 'http://localhost:8088', NOW);
    expect(d.quick.map((q) => [q.label, q.icon, q.go])).toEqual([
      ['Create Assignment', 'notes', '/teach/assignments/new'],
      ['Send Message', 'chat', '/messages/new'],
      ['Open Resources', 'book', '/learn/library'],
      ['View Analytics', 'chart', 'analytics'],
    ]);
  });

  test('maps next class, assets, action queue, flagged learners and earnings from the API', () => {
    const d = teacherDashboardFromApi(sampleApi, 'Sarah', 'http://localhost:8088', NOW);
    expect(d.firstName).toBe('Sarah');
    expect(d.independent).toBe(true);
    expect(d.dateISO).toBe('2026-10-26');
    expect(d.nextClass?.subject).toBe('O-Level Mathematics');
    expect(d.nextClass?.shortTopic).toBe('Quadratic Equations');
    expect(d.nextClass?.thumb).toEqual({ uri: 'http://localhost:8088/api/v1/site/assets/teacher-home/teacher-home-live.jpg' });
    expect(d.queue.map((q) => q.id)).toEqual(['grade', 'support', 'messages', 'tutoring', 'tomorrow']);
    expect(d.queueTotal).toBe(12 + 5 + 8 + 1 + 1);
    expect(d.flagged[0].photo).toEqual({ uri: 'http://localhost:8088/api/v1/site/assets/teacher-home/teacher-home-emmanuel.png' });
    expect(d.earnings.week).toBe(860_000);
    expect(d.earnings.changePct).toBe(12);
    // Lessons and tutoring open the teacher's own pages, never the learners' (audit F-005).
    expect(d.queue.slice(3).map((q) => q.go)).toEqual(['/teach-live', '/teach-live']);
    expect(d.schedule.map((x) => x.go)).toEqual(['/teach-live', '/teach-live']);
    expect(d.schedule).toHaveLength(2);
    expect(d.schedule[0].live).toBe('In 25 min');
  });

  test('writes the next class, the schedule and the action queue as the approved design does', () => {
    const d = teacherDashboardFromApi(sampleApi, 'Sarah', '', NOW);
    expect(d.nextClass?.timeRange).toBe('10:00 AM – 11:00 AM (1 hour)');
    expect(d.schedule[0].time).toBe('10:00 AM – 11:00 AM');
    const item = (id: string) => d.queue.find((q) => q.id === id)!;
    expect(item('grade')).toMatchObject({ title: 'Grade 12 submissions', detail: '12 submissions waiting', tag: '3 overdue', tone: 'red' });
    expect(item('support').detail).toBe('5 students struggling');
    expect(item('messages')).toMatchObject({ detail: '8 new messages', tag: '8 new', tone: 'red' });
    expect(item('tomorrow')).toMatchObject({ detail: 'O-Level Science: Photosynthesis', tag: 'Due today', tone: 'red', icon: 'notes' });
  });

  test('handles a brand-new independent teacher with zero records cleanly', () => {
    const empty: ApiTeacherHome = {
      date: '2026-10-26',
      week: 1,
      weeks: 13,
      independent: true,
      first_class_id: null,
      next_class: null,
      ungraded: { count: 0, overdue: 0 },
      struggling: 0,
      unread_messages: 0,
      pending_tutoring: 0,
      tomorrow_lesson: null,
      earnings: {
        currency: 'UGX',
        week_minor: 0,
        change_pct: null,
        month_minor: 0,
        all_time_minor: 0,
        days: [
          { day: 'Mon', amount_minor: 0 },
          { day: 'Tue', amount_minor: 0 },
          { day: 'Wed', amount_minor: 0 },
          { day: 'Thu', amount_minor: 0 },
          { day: 'Fri', amount_minor: 0 },
          { day: 'Sat', amount_minor: 0 },
          { day: 'Sun', amount_minor: 0 },
        ],
      },
      flagged: [],
      schedule: [],
    };
    const d = teacherDashboardFromApi(empty, 'Amina', '', NOW);
    expect(d.nextClass).toBeNull();
    expect(d.queue).toEqual([]);
    expect(d.queueTotal).toBe(0);
    expect(d.flagged).toEqual([]);
    expect(d.schedule).toEqual([]);
    expect(d.earnings.changePct).toBeNull();
  });

  test('offers a Teams meeting only for a live session that is not on Teams yet', () => {
    const live = (meeting_link: string) =>
      teacherDashboardFromApi({ ...sampleApi, next_class: { ...sampleApi.next_class!, id: 7, source: 'live_session', meeting_link } }, 'Sarah', '', NOW).nextClass;
    expect(live('https://meet.google.com/abc-defg-hij')?.teamsSessionId).toBe(7);
    expect(live('https://teams.microsoft.com/l/meetup-join/19%3ameeting_x%40thread.v2/0')?.teamsSessionId).toBeNull();
    expect(teacherDashboardFromApi(sampleApi, 'Sarah', '', NOW).nextClass?.teamsSessionId).toBeNull();
    // Whatever room it uses, opening it records that the teacher came to the lesson.
    expect(live('https://teams.microsoft.com/l/meetup-join/19%3ameeting_x%40thread.v2/0')?.liveSessionId).toBe(7);
    expect(teacherDashboardFromApi(sampleApi, 'Sarah', '', NOW).nextClass?.liveSessionId).toBeNull();
  });

  test('round-trips ISO dates without timezone drift', () => {
    const d = fromISODate('2026-12-05', NOW);
    expect(toISODate(d)).toBe('2026-12-05');
  });
});
