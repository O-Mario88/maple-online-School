import type { components } from '@/lib/api/schema';
import { greeting } from '@/lib/home';
import type { WorkItem } from '@/lib/learning/work';
import type { SubjectMark } from '@/lib/reports/queries';

import { clockLength, dashboardFromApi, type DashboardSources, shortAgo, streakGoal, streakMessage } from './dashboard';

type ApiHome = components['schemas']['LearnerHome'];

// Wednesday 2 December 2026, 08:00 in Kampala.
const NOW = new Date('2026-12-02T05:00:00Z');
const at = (iso: string) => new Date(iso).toISOString();

const home: ApiHome = {
  goal: { target: 90 },
  progress: { week_change: 4 },
  streak: { days: 8, today: true },
  reading: { item: 'a1b2', title: 'Our Changing Earth', subject: 'Geography', topic: '', percent: 65, cover: '/api/v1/site/assets/learner-home/earth.png' },
  recorded: [
    { lesson: 20, title: 'The Pythagorean Theorem', subject: 'Mathematics', level: 'S3', seconds: 1104, picture: '/api/v1/site/assets/learner-home/maths.png' },
    { lesson: 21, title: 'Human Cell Structure', subject: 'Biology', level: 'S3', seconds: 1330, picture: null },
  ],
  photos: { hero: '/api/v1/site/assets/learner-home/hero.png', hero_phone: null, live: '/api/v1/site/assets/learner-home/live.png', assignments: null },
  practice: null,
};

const work = (assessmentId: number, title: string, state: WorkItem['state'], dueAt: string | null): WorkItem => ({ assessmentId, title, state, maxScore: '100', dueAt });

const mark = (id: number, title: string, total: string | null): SubjectMark => ({
  id,
  student: 5,
  student_name: 'Daniel Okello',
  assigned_class: id,
  class_title: 'Senior 3', subject_name: title, out_of_100: false,
  term: 1,
  term_name: 'Term 3 2026',
  formative_score: '0',
  summative_score: '0',
  total_score: total,
  grade_letter: null,
  descriptor: null,
  teacher_remarks: null,
  finalized_by: null,
  finalized_at: NOW.toISOString(),
});

const session = (id: number, title: string, start: string, lesson: number) => ({
  id,
  title,
  hostName: 'Ms. Achieng',
  status: 'scheduled' as const,
  scheduled_start: at(start),
  duration_minutes: 60,
  meeting_link: '',
  replay_url: null,
  lesson,
});

const notice = (id: number, kind: string, title: string, created: string) => ({ id, kind, title, body: `About ${title}`, link: '/inbox', created_at: at(created), read_at: null });

const sources: DashboardSources = {
  firstName: 'Daniel',
  home,
  work: [
    work(1, 'Algebra Worksheet', 'todo', '2026-12-04T14:00:00Z'),
    work(2, 'Science Lab Report', 'todo', '2026-12-05T14:00:00Z'),
    work(3, 'Quadratic Equations – Problem Set 2', 'submitted', '2026-12-07T14:00:00Z'),
    work(4, 'Mathematics: Topic quiz 1', 'graded', null),
    work(5, 'Physics: Topic quiz 1', 'graded', null),
  ],
  // Fractions starts at 09:00 Kampala and opens 15 minutes before; Algebra is tomorrow; Revision is in nine days.
  sessions: [
    session(7, 'Fractions and Decimals', '2026-12-02T06:00:00Z', 70),
    session(8, 'Algebra', '2026-12-03T06:00:00Z', 71),
    session(9, 'Revision', '2026-12-11T06:00:00Z', 72),
  ],
  // Lesson 70 is the Fractions live class; 80 is a lesson of its own this week, 81 next month, 82 a draft.
  lessons: [
    { id: 70, scheduled_at: at('2026-12-02T06:00:00Z'), access_mode: 'published' },
    { id: 80, scheduled_at: at('2026-12-04T06:00:00Z'), access_mode: 'published' },
    { id: 81, scheduled_at: at('2027-01-04T06:00:00Z'), access_mode: 'published' },
    { id: 82, scheduled_at: at('2026-12-04T07:00:00Z'), access_mode: 'draft' },
  ],
  marks: [mark(1, 'Mathematics', '92.00'), mark(2, 'English', '84.00'), mark(3, 'Biology', '90.00'), mark(4, 'Physics', null)],
  notices: [
    notice(1, 'payment', 'Payment received', '2026-12-02T04:30:00Z'),
    notice(2, 'announcement', 'End of Term Assessments', '2026-12-02T03:00:00Z'),
    notice(3, 'announcement', 'Career Talk: STEM Opportunities', '2026-12-01T05:00:00Z'),
    notice(4, 'announcement', 'New Books in the Library', '2026-11-30T05:00:00Z'),
    notice(5, 'announcement', 'Sports Day', '2026-11-20T05:00:00Z'),
  ],
};

describe('the learner’s home from the API', () => {
  test('the hero greets the learner on today’s date', () => {
    const d = dashboardFromApi(sources, 'http://api.test', NOW);
    expect(d.date).toBe('WEDNESDAY, 2 DECEMBER');
    expect(d.greeting).toBe(`${greeting(NOW)}, Daniel`);
    expect(d.hero).toEqual({ uri: 'http://api.test/api/v1/site/assets/learner-home/hero.png' });
  });

  test('the numbers: term average, work to do, work marked and live classes this week', () => {
    const d = dashboardFromApi(sources, '', NOW);
    expect(d.progress).toBe(89);
    expect(d.progressDelta).toBe('+4% this week');
    expect([d.toDo, d.marked]).toEqual([2, 2]);
    // Fractions and Algebra, and lesson 80 (lesson 70 is the Fractions live class; Revision and 81 are later, 82 a draft).
    expect(d.upcoming).toBe(3);
  });

  test('how the term average moved this week, if it was marked a week ago', () => {
    const moved = (week_change: number | null) => dashboardFromApi({ ...sources, home: { ...home, progress: { week_change } } }, '', NOW).progressDelta;
    expect(moved(-3)).toBe('−3% this week');
    expect(moved(0)).toBe('No change this week');
    expect(moved(null)).toBeNull();
  });

  test('the first three pieces of work, to do first, each opening its assignment', () => {
    const d = dashboardFromApi(sources, '', NOW);
    expect(d.work.map((w) => [w.title, w.state, w.due])).toEqual([
      ['Algebra Worksheet', 'todo', 'Due Fri 4 Dec'],
      ['Science Lab Report', 'todo', 'Due Sat 5 Dec'],
      ['Quadratic Equations – Problem Set 2', 'submitted', null],
    ]);
    expect(d.work[0].href).toEqual({ pathname: '/learn/assignments/[id]', params: { id: '1' } });
    const activity = { ...work(-229, 'Sharing water', 'todo', null), link: '/learn/assignments/activity/class-112/229' };
    expect(dashboardFromApi({ ...sources, work: [activity] }, '', NOW).work[0]).toMatchObject({ id: activity.link, href: activity.link });
  });

  test('the next live class, joinable from 15 minutes before it starts', () => {
    const d = dashboardFromApi(sources, '', NOW);
    expect(d.live).toEqual({ title: 'Fractions and Decimals', day: 'Wed 2 Dec', time: '09:00 – 10:00', teacher: 'Ms. Achieng', joinable: false, session: null });
    const soon = dashboardFromApi(sources, '', new Date('2026-12-02T05:50:00Z'));
    expect([soon.live?.joinable, soon.live?.session]).toEqual([true, 7]);
    expect(dashboardFromApi({ ...sources, sessions: [] }, '', NOW).live).toBeNull();
    expect(d.liveArt).toEqual({ uri: '/api/v1/site/assets/learner-home/live.png' });
  });

  test('the marked subjects, best first; the goal and streak', () => {
    const d = dashboardFromApi(sources, '', NOW);
    expect(d.subjects).toEqual([
      { subject: 'Mathematics', score: 92 },
      { subject: 'Biology', score: 90 },
      { subject: 'English', score: 84 },
    ]);
    expect([d.goal, d.streak]).toEqual([90, { days: 8, today: true }]);
  });

  test('the book being read and the recorded lessons not yet watched', () => {
    const d = dashboardFromApi(sources, '', NOW);
    expect(d.reading).toEqual({
      title: 'Our Changing Earth',
      subject: 'Geography',
      topic: '',
      percent: 65,
      cover: { uri: '/api/v1/site/assets/learner-home/earth.png' },
      href: { pathname: '/learn/library/[id]', params: { id: 'a1b2' } },
    });
    expect(d.recorded.map((r) => [r.title, r.subject, r.level, r.length, r.picture])).toEqual([
      ['The Pythagorean Theorem', 'Mathematics', 'S3', '18:24', { uri: '/api/v1/site/assets/learner-home/maths.png' }],
      ['Human Cell Structure', 'Biology', 'S3', '22:10', null],
    ]);
    expect(d.recorded[0].href).toEqual({ pathname: '/learn/lesson', params: { id: '20' } });
  });

  test('the three newest announcements, and nothing else from the inbox', () => {
    const d = dashboardFromApi(sources, '', NOW);
    expect(d.notices.map((n) => [n.title, n.detail, n.ago])).toEqual([
      ['End of Term Assessments', 'About End of Term Assessments', '2h ago'],
      ['Career Talk: STEM Opportunities', 'About Career Talk: STEM Opportunities', '1d ago'],
      ['New Books in the Library', 'About New Books in the Library', '2d ago'],
    ]);
    expect(d.notices[0]).toMatchObject({ icon: 'megaphone', href: '/inbox' });
  });

  test('an announcement says how long ago it came as the design writes it', () => {
    expect(shortAgo('2026-12-02T04:59:30Z', NOW)).toBe('Just now');
    expect(shortAgo('2026-12-02T04:20:00Z', NOW)).toBe('40m ago');
    expect(shortAgo('2026-11-26T05:00:00Z', NOW)).toBe('6d ago');
    expect(shortAgo('2026-11-20T05:00:00Z', NOW)).toBe('Fri 20 Nov');
  });

  test('a learner with no school reads their own practice, and a subject they have not practised says so', () => {
    const practice = { average: 86, subjects: [{ subject: 'Biology', score: 93 }, { subject: 'Mathematics', score: 80 }, { subject: 'History', score: null }] };
    const d = dashboardFromApi({ ...sources, home: { ...home, practice } }, '', NOW);

    expect(d).toMatchObject({ own: true, progress: 86, progressDelta: null, subjects: practice.subjects });
    expect(dashboardFromApi(sources, '', NOW).own).toBe(false);
  });

  test('a new learner’s home, before the API answers or with nothing yet', () => {
    const d = dashboardFromApi({ firstName: 'Amina', home: undefined, work: [], sessions: [], lessons: [], marks: [], notices: [] }, '', NOW);
    expect(d).toMatchObject({
      hero: null,
      progress: null,
      toDo: 0,
      marked: 0,
      upcoming: 0,
      live: null,
      reading: null,
      goal: null,
      streak: { days: 0, today: false },
      achievement: null,
      liveArt: null,
      workArt: null,
    });
    expect([d.work, d.subjects, d.notices, d.recorded]).toEqual([[], [], [], []]);
  });

  test('the streak’s next milestone', () => {
    expect([0, 1, 8, 10, 13, 29, 400].map((days) => streakGoal(days))).toEqual([
      { target: 3, left: 3 },
      { target: 3, left: 2 },
      { target: 10, left: 2 },
      { target: 14, left: 4 },
      { target: 14, left: 1 },
      { target: 30, left: 1 },
      { target: 500, left: 100 },
    ]);
  });

  test('what the streak card says', () => {
    expect(streakMessage({ days: 8, today: true })).toBe('Keep it up! Learn for 2 more days to reach 10 days.');
    expect(streakMessage({ days: 13, today: true })).toBe('Keep it up! Learn for 1 more day to reach 14 days.');
    expect(streakMessage({ days: 3, today: false })).toBe('Learn something today to keep your 3-day streak going.');
    expect(streakMessage({ days: 0, today: false })).toBe('Learn something today to start a streak.');
  });

  test('a recording’s length reads as a clock', () => {
    expect([clockLength(1104), clockLength(59), clockLength(3723)]).toEqual(['18:24', '0:59', '1:02:03']);
  });
});
