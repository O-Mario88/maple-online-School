/**
 * Sample for the school's Lessons page (Edwin, 21 Dec 2026), at Kampala Hill School: what the Go API answers for the
 * live lessons the seeder stores (api/cmd/seed-design, lessontracking.go) on 21 December 2026. Illustrative.
 */
import type { LessonInput, LessonsInput, Period } from '@/features/school/lessons/lessons';
import type { components } from '@/lib/api/schema';

const PAGE_SIZE = 20;

const lessons: LessonInput[] = [
  {id: 6, title: 'S3 English · Summary', class: {id: 8, name: 'English'}, teacher: {id: 49, name: 'Mr. Okello'}, subject: 'English', starts_at: '2026-12-21T10:20:00+03:00', minutes: 40, state: 'missed', teacher_joined_at: null, late_minutes: 0, expected: 0, attended: 0, late: 0, register: false, recorded_seconds: 0},
  {id: 5, title: 'S3 Maths · Quadratics', class: {id: 9, name: 'Mathematics'}, teacher: {id: 51, name: 'Ms. Achieng'}, subject: 'Mathematics', starts_at: '2026-12-21T08:40:00+03:00', minutes: 40, state: 'missed', teacher_joined_at: null, late_minutes: 0, expected: 0, attended: 0, late: 0, register: false, recorded_seconds: 0},
  {id: 4, title: 'S3 Maths · Equations', class: {id: 9, name: 'Mathematics'}, teacher: {id: 51, name: 'Ms. Achieng'}, subject: 'Mathematics', starts_at: '2026-12-20T08:40:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-12-20T08:35:00+03:00', late_minutes: 0, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 3, title: 'S3 English · Reports', class: {id: 8, name: 'English'}, teacher: {id: 49, name: 'Mr. Okello'}, subject: 'English', starts_at: '2026-12-20T08:00:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-12-20T08:01:00+03:00', late_minutes: 0, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 84, title: 'Quadratic Equations – Solving by Factorization', class: {id: 93, name: 'Term 3 Cohort A'}, teacher: {id: 1, name: 'Sarah N.'}, subject: 'Mathematics', starts_at: '2026-12-19T10:00:00+03:00', minutes: 60, state: 'completed', teacher_joined_at: '2026-12-19T09:58:00+03:00', late_minutes: 0, expected: 28, attended: 25, late: 4, register: true, recorded_seconds: 3600},
  {id: 116, title: 'Reading Maps and Scale', class: {id: 88, name: 'S3 East'}, teacher: {id: 32, name: 'Agnes Nakato'}, subject: '', starts_at: '2026-12-17T09:00:00+03:00', minutes: 40, state: 'missed', teacher_joined_at: null, late_minutes: 0, expected: 0, attended: 0, late: 0, register: false, recorded_seconds: 0},
  {id: 85, title: 'Factorisation', class: {id: 93, name: 'Term 3 Cohort A'}, teacher: {id: 1, name: 'Sarah N.'}, subject: 'Mathematics', starts_at: '2026-12-16T14:00:00+03:00', minutes: 40, state: 'completed', teacher_joined_at: '2026-12-16T13:56:00+03:00', late_minutes: 0, expected: 28, attended: 23, late: 0, register: true, recorded_seconds: 2400},
  {id: 86, title: 'Completing the Square', class: {id: 93, name: 'Term 3 Cohort A'}, teacher: {id: 1, name: 'Sarah N.'}, subject: 'Mathematics', starts_at: '2026-12-12T14:00:00+03:00', minutes: 40, state: 'completed', teacher_joined_at: '2026-12-12T14:09:00+03:00', late_minutes: 9, expected: 28, attended: 23, late: 0, register: true, recorded_seconds: 2400},
  {id: 117, title: 'Weather and Climate', class: {id: 88, name: 'S3 East'}, teacher: {id: 32, name: 'Agnes Nakato'}, subject: '', starts_at: '2026-12-10T09:00:00+03:00', minutes: 40, state: 'cancelled', teacher_joined_at: null, late_minutes: 0, expected: 0, attended: 0, late: 0, register: false, recorded_seconds: 0},
  {id: 87, title: 'The Quadratic Formula', class: {id: 93, name: 'Term 3 Cohort A'}, teacher: {id: 1, name: 'Sarah N.'}, subject: 'Mathematics', starts_at: '2026-12-09T14:00:00+03:00', minutes: 40, state: 'completed', teacher_joined_at: '2026-12-09T14:02:00+03:00', late_minutes: 0, expected: 28, attended: 23, late: 0, register: true, recorded_seconds: 2400},
  {id: 88, title: 'Simultaneous Equations', class: {id: 93, name: 'Term 3 Cohort A'}, teacher: {id: 1, name: 'Sarah N.'}, subject: 'Mathematics', starts_at: '2026-12-05T14:00:00+03:00', minutes: 40, state: 'completed', teacher_joined_at: '2026-12-05T13:52:00+03:00', late_minutes: 0, expected: 28, attended: 22, late: 0, register: true, recorded_seconds: 2400},
  {id: 89, title: 'Inequalities', class: {id: 93, name: 'Term 3 Cohort A'}, teacher: {id: 1, name: 'Sarah N.'}, subject: 'Mathematics', starts_at: '2026-12-02T14:00:00+03:00', minutes: 40, state: 'completed', teacher_joined_at: '2026-12-02T14:00:00+03:00', late_minutes: 0, expected: 28, attended: 22, late: 0, register: true, recorded_seconds: 2400},
  {id: 90, title: 'Indices', class: {id: 93, name: 'Term 3 Cohort A'}, teacher: {id: 1, name: 'Sarah N.'}, subject: 'Mathematics', starts_at: '2026-11-28T14:00:00+03:00', minutes: 40, state: 'completed', teacher_joined_at: '2026-11-28T13:57:00+03:00', late_minutes: 0, expected: 28, attended: 22, late: 0, register: true, recorded_seconds: 2400},
  {id: 91, title: 'Logarithms', class: {id: 93, name: 'Term 3 Cohort A'}, teacher: {id: 1, name: 'Sarah N.'}, subject: 'Mathematics', starts_at: '2026-11-25T14:00:00+03:00', minutes: 40, state: 'completed', teacher_joined_at: '2026-11-25T13:54:00+03:00', late_minutes: 0, expected: 28, attended: 22, late: 0, register: true, recorded_seconds: 2400},
  {id: 92, title: 'Sequences', class: {id: 93, name: 'Term 3 Cohort A'}, teacher: {id: 1, name: 'Sarah N.'}, subject: 'Mathematics', starts_at: '2026-11-21T14:00:00+03:00', minutes: 40, state: 'completed', teacher_joined_at: '2026-11-21T13:53:00+03:00', late_minutes: 0, expected: 28, attended: 22, late: 0, register: true, recorded_seconds: 2400},
  {id: 93, title: 'Arithmetic Progressions', class: {id: 93, name: 'Term 3 Cohort A'}, teacher: {id: 1, name: 'Sarah N.'}, subject: 'Mathematics', starts_at: '2026-11-18T14:00:00+03:00', minutes: 40, state: 'completed', teacher_joined_at: '2026-11-18T14:14:00+03:00', late_minutes: 14, expected: 28, attended: 22, late: 0, register: true, recorded_seconds: 2400},
  {id: 94, title: 'Geometric Progressions', class: {id: 93, name: 'Term 3 Cohort A'}, teacher: {id: 1, name: 'Sarah N.'}, subject: 'Mathematics', starts_at: '2026-11-14T14:00:00+03:00', minutes: 40, state: 'completed', teacher_joined_at: '2026-11-14T13:55:00+03:00', late_minutes: 0, expected: 28, attended: 22, late: 0, register: true, recorded_seconds: 2400},
  {id: 95, title: 'Coordinate Geometry', class: {id: 93, name: 'Term 3 Cohort A'}, teacher: {id: 1, name: 'Sarah N.'}, subject: 'Mathematics', starts_at: '2026-11-11T14:00:00+03:00', minutes: 40, state: 'completed', teacher_joined_at: '2026-11-11T14:01:00+03:00', late_minutes: 0, expected: 28, attended: 22, late: 0, register: true, recorded_seconds: 2400},
  {id: 96, title: 'Gradients', class: {id: 93, name: 'Term 3 Cohort A'}, teacher: {id: 1, name: 'Sarah N.'}, subject: 'Mathematics', starts_at: '2026-11-04T14:00:00+03:00', minutes: 40, state: 'completed', teacher_joined_at: '2026-11-04T13:58:00+03:00', late_minutes: 0, expected: 28, attended: 22, late: 0, register: true, recorded_seconds: 2400},
  {id: 115, title: 'Biology live class', class: {id: 11, name: 'Biology'}, teacher: {id: 52, name: 'Ms. Nambasa'}, subject: 'Biology', starts_at: '2026-11-03T10:20:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-11-03T10:16:00+03:00', late_minutes: 0, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 114, title: 'Physics live class', class: {id: 10, name: 'Physics'}, teacher: {id: 51, name: 'Ms. Achieng'}, subject: 'Physics', starts_at: '2026-11-03T08:00:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-11-03T08:09:00+03:00', late_minutes: 9, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 113, title: 'Trigonometry', class: {id: 9, name: 'Mathematics'}, teacher: {id: 51, name: 'Ms. Achieng'}, subject: 'Mathematics', starts_at: '2026-11-02T10:20:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-11-02T10:22:00+03:00', late_minutes: 0, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 112, title: 'English live class', class: {id: 8, name: 'English'}, teacher: {id: 49, name: 'Mr. Okello'}, subject: 'English', starts_at: '2026-11-02T08:00:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-11-02T07:52:00+03:00', late_minutes: 0, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 97, title: 'Linear Graphs', class: {id: 93, name: 'Term 3 Cohort A'}, teacher: {id: 1, name: 'Sarah N.'}, subject: 'Mathematics', starts_at: '2026-10-31T14:00:00+03:00', minutes: 40, state: 'completed', teacher_joined_at: '2026-10-31T14:00:00+03:00', late_minutes: 0, expected: 28, attended: 22, late: 0, register: true, recorded_seconds: 2400},
  {id: 111, title: 'Stoichiometry & Moles', class: {id: 13, name: 'Chemistry'}, teacher: {id: 52, name: 'Ms. Nambasa'}, subject: 'Chemistry', starts_at: '2026-10-30T10:20:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-10-30T10:17:00+03:00', late_minutes: 0, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 110, title: 'Geography live class', class: {id: 12, name: 'Geography'}, teacher: {id: 49, name: 'Mr. Okello'}, subject: 'Geography', starts_at: '2026-10-30T08:00:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-10-30T07:54:00+03:00', late_minutes: 0, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 109, title: 'Cell Structure', class: {id: 11, name: 'Biology'}, teacher: {id: 52, name: 'Ms. Nambasa'}, subject: 'Biology', starts_at: '2026-10-29T10:20:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-10-29T10:13:00+03:00', late_minutes: 0, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 108, title: 'Work, Energy & Power', class: {id: 10, name: 'Physics'}, teacher: {id: 51, name: 'Ms. Achieng'}, subject: 'Physics', starts_at: '2026-10-29T08:00:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-10-29T08:14:00+03:00', late_minutes: 14, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 107, title: 'Geometry & Mensuration', class: {id: 9, name: 'Mathematics'}, teacher: {id: 51, name: 'Ms. Achieng'}, subject: 'Mathematics', starts_at: '2026-10-28T10:20:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-10-28T10:15:00+03:00', late_minutes: 0, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 106, title: 'English live class', class: {id: 8, name: 'English'}, teacher: {id: 49, name: 'Mr. Okello'}, subject: 'English', starts_at: '2026-10-28T08:00:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-10-28T08:01:00+03:00', late_minutes: 0, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 105, title: 'Acids, Bases & Salts', class: {id: 13, name: 'Chemistry'}, teacher: {id: 52, name: 'Ms. Nambasa'}, subject: 'Chemistry', starts_at: '2026-10-27T10:20:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-10-27T10:18:00+03:00', late_minutes: 0, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 104, title: 'Geography live class', class: {id: 12, name: 'Geography'}, teacher: {id: 49, name: 'Mr. Okello'}, subject: 'Geography', starts_at: '2026-10-27T08:00:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-10-27T07:56:00+03:00', late_minutes: 0, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 103, title: 'Respiration', class: {id: 11, name: 'Biology'}, teacher: {id: 52, name: 'Ms. Nambasa'}, subject: 'Biology', starts_at: '2026-10-26T10:20:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-10-26T10:29:00+03:00', late_minutes: 9, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 102, title: 'Linear & Non-Linear Motion', class: {id: 10, name: 'Physics'}, teacher: {id: 51, name: 'Ms. Achieng'}, subject: 'Physics', starts_at: '2026-10-26T08:00:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-10-26T08:02:00+03:00', late_minutes: 0, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 98, title: 'Ratio and Proportion', class: {id: 93, name: 'Term 3 Cohort A'}, teacher: {id: 1, name: 'Sarah N.'}, subject: 'Mathematics', starts_at: '2026-10-24T14:00:00+03:00', minutes: 40, state: 'completed', teacher_joined_at: '2026-10-24T13:52:00+03:00', late_minutes: 0, expected: 28, attended: 22, late: 0, register: true, recorded_seconds: 2400},
  {id: 101, title: 'Quadratic Equations', class: {id: 9, name: 'Mathematics'}, teacher: {id: 51, name: 'Ms. Achieng'}, subject: 'Mathematics', starts_at: '2026-10-23T10:20:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-10-23T10:20:00+03:00', late_minutes: 0, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 100, title: 'Formal Writing', class: {id: 8, name: 'English'}, teacher: {id: 49, name: 'Mr. Okello'}, subject: 'English', starts_at: '2026-10-23T08:00:00+03:00', minutes: 40, state: 'held', teacher_joined_at: '2026-10-23T07:57:00+03:00', late_minutes: 0, expected: 1, attended: 1, late: 0, register: true, recorded_seconds: 0},
  {id: 7, title: 'S3 Physics · Motion', class: {id: 10, name: 'Physics'}, teacher: {id: 51, name: 'Ms. Achieng'}, subject: 'Physics', starts_at: '2026-12-22T08:00:00+03:00', minutes: 40, state: 'upcoming', teacher_joined_at: null, late_minutes: 0, expected: 4, attended: 0, late: 0, register: false, recorded_seconds: 0},
  {id: 8, title: 'S3 Biology · Respiration', class: {id: 11, name: 'Biology'}, teacher: {id: 52, name: 'Ms. Nambasa'}, subject: 'Biology', starts_at: '2026-12-22T10:20:00+03:00', minutes: 40, state: 'upcoming', teacher_joined_at: null, late_minutes: 0, expected: 4, attended: 0, late: 0, register: false, recorded_seconds: 0},
  {id: 1, title: 'Quadratic Equations – Solving by Factorization', class: {id: 1, name: 'O-Level Mathematics'}, teacher: {id: 1, name: 'Sarah N.'}, subject: '', starts_at: '2026-12-22T18:00:00+03:00', minutes: 60, state: 'upcoming', teacher_joined_at: null, late_minutes: 0, expected: 30, attended: 0, late: 0, register: false, recorded_seconds: 0},
  {id: 9, title: 'S3 Geography · Map Work', class: {id: 12, name: 'Geography'}, teacher: {id: 49, name: 'Mr. Okello'}, subject: 'Geography', starts_at: '2026-12-23T09:20:00+03:00', minutes: 40, state: 'upcoming', teacher_joined_at: null, late_minutes: 0, expected: 4, attended: 0, late: 0, register: false, recorded_seconds: 0},
  {id: 2, title: 'Investigating Soil Types & Conservation', class: {id: 2, name: 'O-Level Science'}, teacher: {id: 1, name: 'Sarah N.'}, subject: '', starts_at: '2026-12-23T13:00:00+03:00', minutes: 60, state: 'upcoming', teacher_joined_at: null, late_minutes: 0, expected: 3, attended: 0, late: 0, register: false, recorded_seconds: 0},
];

type Figures = Omit<LessonsInput, 'school' | 'lessons' | 'classes' | 'count' | 'page' | 'page_size'>;

const figures: Record<Period, Figures> = {
  day: {
    period: 'day',
    back: 0,
    start: '2026-12-21',
    end: '2026-12-21',
    term: 'Term 3 2026',
    totals: {scheduled: 2, upcoming: 0, cancelled: 0, missed: 2, now: 0, waiting: 0, held: {done: 0, of: 2}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
    trend: [
    ],
    teachers: [
      {id: 49, name: 'Mr. Okello', photo_url: '', classes: [{id: 8, name: 'English'}, {id: 12, name: 'Geography'}], scheduled: 1, upcoming: 0, cancelled: 0, missed: 1, now: 0, waiting: 0, held: {done: 0, of: 1}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 51, name: 'Ms. Achieng', photo_url: '', classes: [{id: 9, name: 'Mathematics'}, {id: 10, name: 'Physics'}], scheduled: 1, upcoming: 0, cancelled: 0, missed: 1, now: 0, waiting: 0, held: {done: 0, of: 1}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 32, name: 'Agnes Nakato', photo_url: '', classes: [{id: 88, name: 'S3 East'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 12, name: 'Mr. J. Ochieng', photo_url: '', classes: [{id: 6, name: 'Primary 4B'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 9, name: 'Mr. Kato', photo_url: '', classes: [{id: 4, name: 'Primary 6 Mathematics'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 11, name: 'Mrs. A. Namaganda', photo_url: '', classes: [{id: 5, name: 'Primary 4A'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 15, name: 'Mrs. L. Atim', photo_url: '', classes: [{id: 7, name: 'Primary 4C'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 52, name: 'Ms. Nambasa', photo_url: '', classes: [{id: 11, name: 'Biology'}, {id: 13, name: 'Chemistry'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 1, name: 'Sarah N.', photo_url: '', classes: [{id: 92, name: 'O-Level English'}, {id: 1, name: 'O-Level Mathematics'}, {id: 90, name: 'O-Level Mathematics'}, {id: 2, name: 'O-Level Science'}, {id: 91, name: 'O-Level Science'}, {id: 93, name: 'Term 3 Cohort A'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
    ],
  },
  week: {
    period: 'week',
    back: 0,
    start: '2026-12-21',
    end: '2026-12-27',
    term: 'Term 3 2026',
    totals: {scheduled: 7, upcoming: 5, cancelled: 0, missed: 2, now: 0, waiting: 0, held: {done: 0, of: 2}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
    trend: [
      {start: '2026-12-21', held: 0, missed: 2, attendance: {done: 0, of: 0}},
      {start: '2026-12-22', held: 0, missed: 0, attendance: {done: 0, of: 0}},
      {start: '2026-12-23', held: 0, missed: 0, attendance: {done: 0, of: 0}},
      {start: '2026-12-24', held: 0, missed: 0, attendance: {done: 0, of: 0}},
      {start: '2026-12-25', held: 0, missed: 0, attendance: {done: 0, of: 0}},
      {start: '2026-12-26', held: 0, missed: 0, attendance: {done: 0, of: 0}},
      {start: '2026-12-27', held: 0, missed: 0, attendance: {done: 0, of: 0}},
    ],
    teachers: [
      {id: 49, name: 'Mr. Okello', photo_url: '', classes: [{id: 8, name: 'English'}, {id: 12, name: 'Geography'}], scheduled: 2, upcoming: 1, cancelled: 0, missed: 1, now: 0, waiting: 0, held: {done: 0, of: 1}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 51, name: 'Ms. Achieng', photo_url: '', classes: [{id: 9, name: 'Mathematics'}, {id: 10, name: 'Physics'}], scheduled: 2, upcoming: 1, cancelled: 0, missed: 1, now: 0, waiting: 0, held: {done: 0, of: 1}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 52, name: 'Ms. Nambasa', photo_url: '', classes: [{id: 11, name: 'Biology'}, {id: 13, name: 'Chemistry'}], scheduled: 1, upcoming: 1, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 1, name: 'Sarah N.', photo_url: '', classes: [{id: 92, name: 'O-Level English'}, {id: 1, name: 'O-Level Mathematics'}, {id: 90, name: 'O-Level Mathematics'}, {id: 2, name: 'O-Level Science'}, {id: 91, name: 'O-Level Science'}, {id: 93, name: 'Term 3 Cohort A'}], scheduled: 2, upcoming: 2, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 32, name: 'Agnes Nakato', photo_url: '', classes: [{id: 88, name: 'S3 East'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 12, name: 'Mr. J. Ochieng', photo_url: '', classes: [{id: 6, name: 'Primary 4B'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 9, name: 'Mr. Kato', photo_url: '', classes: [{id: 4, name: 'Primary 6 Mathematics'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 11, name: 'Mrs. A. Namaganda', photo_url: '', classes: [{id: 5, name: 'Primary 4A'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 15, name: 'Mrs. L. Atim', photo_url: '', classes: [{id: 7, name: 'Primary 4C'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
    ],
  },
  month: {
    period: 'month',
    back: 0,
    start: '2026-12-01',
    end: '2026-12-31',
    term: 'Term 3 2026',
    totals: {scheduled: 17, upcoming: 5, cancelled: 1, missed: 3, now: 0, waiting: 0, held: {done: 8, of: 11}, completed: 6, on_time: {done: 7, of: 8}, attendance: {done: 140, of: 170}, learners_on_time: {done: 136, of: 140}, unmarked: 0},
    trend: [
      {start: '2026-11-30', held: 2, missed: 0, attendance: {done: 44, of: 56}},
      {start: '2026-12-07', held: 2, missed: 0, attendance: {done: 46, of: 56}},
      {start: '2026-12-14', held: 4, missed: 1, attendance: {done: 50, of: 58}},
      {start: '2026-12-21', held: 0, missed: 2, attendance: {done: 0, of: 0}},
      {start: '2026-12-28', held: 0, missed: 0, attendance: {done: 0, of: 0}},
    ],
    teachers: [
      {id: 32, name: 'Agnes Nakato', photo_url: '', classes: [{id: 88, name: 'S3 East'}], scheduled: 2, upcoming: 0, cancelled: 1, missed: 1, now: 0, waiting: 0, held: {done: 0, of: 1}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 49, name: 'Mr. Okello', photo_url: '', classes: [{id: 8, name: 'English'}, {id: 12, name: 'Geography'}], scheduled: 3, upcoming: 1, cancelled: 0, missed: 1, now: 0, waiting: 0, held: {done: 1, of: 2}, completed: 0, on_time: {done: 1, of: 1}, attendance: {done: 1, of: 1}, learners_on_time: {done: 1, of: 1}, unmarked: 0},
      {id: 51, name: 'Ms. Achieng', photo_url: '', classes: [{id: 9, name: 'Mathematics'}, {id: 10, name: 'Physics'}], scheduled: 3, upcoming: 1, cancelled: 0, missed: 1, now: 0, waiting: 0, held: {done: 1, of: 2}, completed: 0, on_time: {done: 1, of: 1}, attendance: {done: 1, of: 1}, learners_on_time: {done: 1, of: 1}, unmarked: 0},
      {id: 52, name: 'Ms. Nambasa', photo_url: '', classes: [{id: 11, name: 'Biology'}, {id: 13, name: 'Chemistry'}], scheduled: 1, upcoming: 1, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 1, name: 'Sarah N.', photo_url: '', classes: [{id: 92, name: 'O-Level English'}, {id: 1, name: 'O-Level Mathematics'}, {id: 90, name: 'O-Level Mathematics'}, {id: 2, name: 'O-Level Science'}, {id: 91, name: 'O-Level Science'}, {id: 93, name: 'Term 3 Cohort A'}], scheduled: 8, upcoming: 2, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 6, of: 6}, completed: 6, on_time: {done: 5, of: 6}, attendance: {done: 138, of: 168}, learners_on_time: {done: 134, of: 138}, unmarked: 0},
      {id: 12, name: 'Mr. J. Ochieng', photo_url: '', classes: [{id: 6, name: 'Primary 4B'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 9, name: 'Mr. Kato', photo_url: '', classes: [{id: 4, name: 'Primary 6 Mathematics'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 11, name: 'Mrs. A. Namaganda', photo_url: '', classes: [{id: 5, name: 'Primary 4A'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 15, name: 'Mrs. L. Atim', photo_url: '', classes: [{id: 7, name: 'Primary 4C'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
    ],
  },
  term: {
    period: 'term',
    back: 0,
    start: '2026-10-22',
    end: '2027-01-20',
    term: 'Term 3 2026',
    totals: {scheduled: 42, upcoming: 5, cancelled: 1, missed: 3, now: 0, waiting: 0, held: {done: 33, of: 36}, completed: 15, on_time: {done: 28, of: 33}, attendance: {done: 354, of: 438}, learners_on_time: {done: 350, of: 354}, unmarked: 0},
    trend: [
      {start: '2026-10-19', held: 3, missed: 0, attendance: {done: 24, of: 30}},
      {start: '2026-10-26', held: 11, missed: 0, attendance: {done: 32, of: 38}},
      {start: '2026-11-02', held: 5, missed: 0, attendance: {done: 26, of: 32}},
      {start: '2026-11-09', held: 2, missed: 0, attendance: {done: 44, of: 56}},
      {start: '2026-11-16', held: 2, missed: 0, attendance: {done: 44, of: 56}},
      {start: '2026-11-23', held: 2, missed: 0, attendance: {done: 44, of: 56}},
      {start: '2026-11-30', held: 2, missed: 0, attendance: {done: 44, of: 56}},
      {start: '2026-12-07', held: 2, missed: 0, attendance: {done: 46, of: 56}},
      {start: '2026-12-14', held: 4, missed: 1, attendance: {done: 50, of: 58}},
      {start: '2026-12-21', held: 0, missed: 2, attendance: {done: 0, of: 0}},
      {start: '2026-12-28', held: 0, missed: 0, attendance: {done: 0, of: 0}},
      {start: '2027-01-04', held: 0, missed: 0, attendance: {done: 0, of: 0}},
      {start: '2027-01-11', held: 0, missed: 0, attendance: {done: 0, of: 0}},
      {start: '2027-01-18', held: 0, missed: 0, attendance: {done: 0, of: 0}},
    ],
    teachers: [
      {id: 32, name: 'Agnes Nakato', photo_url: '', classes: [{id: 88, name: 'S3 East'}], scheduled: 2, upcoming: 0, cancelled: 1, missed: 1, now: 0, waiting: 0, held: {done: 0, of: 1}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 49, name: 'Mr. Okello', photo_url: '', classes: [{id: 8, name: 'English'}, {id: 12, name: 'Geography'}], scheduled: 8, upcoming: 1, cancelled: 0, missed: 1, now: 0, waiting: 0, held: {done: 6, of: 7}, completed: 0, on_time: {done: 6, of: 6}, attendance: {done: 6, of: 6}, learners_on_time: {done: 6, of: 6}, unmarked: 0},
      {id: 51, name: 'Ms. Achieng', photo_url: '', classes: [{id: 9, name: 'Mathematics'}, {id: 10, name: 'Physics'}], scheduled: 9, upcoming: 1, cancelled: 0, missed: 1, now: 0, waiting: 0, held: {done: 7, of: 8}, completed: 0, on_time: {done: 5, of: 7}, attendance: {done: 7, of: 7}, learners_on_time: {done: 7, of: 7}, unmarked: 0},
      {id: 52, name: 'Ms. Nambasa', photo_url: '', classes: [{id: 11, name: 'Biology'}, {id: 13, name: 'Chemistry'}], scheduled: 6, upcoming: 1, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 5, of: 5}, completed: 0, on_time: {done: 4, of: 5}, attendance: {done: 5, of: 5}, learners_on_time: {done: 5, of: 5}, unmarked: 0},
      {id: 1, name: 'Sarah N.', photo_url: '', classes: [{id: 92, name: 'O-Level English'}, {id: 1, name: 'O-Level Mathematics'}, {id: 90, name: 'O-Level Mathematics'}, {id: 2, name: 'O-Level Science'}, {id: 91, name: 'O-Level Science'}, {id: 93, name: 'Term 3 Cohort A'}], scheduled: 17, upcoming: 2, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 15, of: 15}, completed: 15, on_time: {done: 13, of: 15}, attendance: {done: 336, of: 420}, learners_on_time: {done: 332, of: 336}, unmarked: 0},
      {id: 12, name: 'Mr. J. Ochieng', photo_url: '', classes: [{id: 6, name: 'Primary 4B'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 9, name: 'Mr. Kato', photo_url: '', classes: [{id: 4, name: 'Primary 6 Mathematics'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 11, name: 'Mrs. A. Namaganda', photo_url: '', classes: [{id: 5, name: 'Primary 4A'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
      {id: 15, name: 'Mrs. L. Atim', photo_url: '', classes: [{id: 7, name: 'Primary 4C'}], scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, held: {done: 0, of: 0}, completed: 0, on_time: {done: 0, of: 0}, attendance: {done: 0, of: 0}, learners_on_time: {done: 0, of: 0}, unmarked: 0},
    ],
  },
};

/** The lessons of a page's dates, and the classes they belong to. */
function pageOf(period: Period): LessonsInput {
  const page = figures[period];
  const held = lessons.filter((l) => l.starts_at.slice(0, 10) >= page.start && l.starts_at.slice(0, 10) <= page.end);
  const classes = [...new Map(held.map((l) => [l.class.id, l.class])).values()].sort((a, b) => a.name.localeCompare(b.name));
  return { ...page, school: 'Kampala Hill School', lessons: held, classes, count: held.length, page: 1, page_size: PAGE_SIZE };
}

const learners: components['schemas']['SchoolLessonDetail']['learners'] = [
  {id: 5, name: 'Daniel Okello', status: 'present', marked: true, joined_at: null},
];

/** Topics taught out of the class level's, by class. */
const delivery = {
  classes: [
    {class: {id: 5, name: 'Primary 4A'}, topics: {done: 0, of: 0}},
    {class: {id: 6, name: 'Primary 4B'}, topics: {done: 0, of: 0}},
    {class: {id: 7, name: 'Primary 4C'}, topics: {done: 0, of: 0}},
    {class: {id: 94, name: 'Primary 5B'}, topics: {done: 0, of: 0}},
    {class: {id: 4, name: 'Primary 6 Mathematics'}, topics: {done: 0, of: 0}},
    {class: {id: 98, name: 'Senior 1 Mathematics'}, topics: {done: 0, of: 4}},
    {class: {id: 1, name: 'O-Level Mathematics'}, topics: {done: 0, of: 0}},
    {class: {id: 2, name: 'O-Level Science'}, topics: {done: 0, of: 0}},
    {class: {id: 11, name: 'Biology'}, topics: {done: 2, of: 3}},
    {class: {id: 13, name: 'Chemistry'}, topics: {done: 2, of: 2}},
    {class: {id: 8, name: 'English'}, topics: {done: 1, of: 2}},
    {class: {id: 12, name: 'Geography'}, topics: {done: 0, of: 1}},
    {class: {id: 9, name: 'Mathematics'}, topics: {done: 6, of: 6}},
    {class: {id: 92, name: 'O-Level English'}, topics: {done: 0, of: 16}},
    {class: {id: 90, name: 'O-Level Mathematics'}, topics: {done: 0, of: 16}},
    {class: {id: 91, name: 'O-Level Science'}, topics: {done: 0, of: 16}},
    {class: {id: 10, name: 'Physics'}, topics: {done: 2, of: 2}},
    {class: {id: 88, name: 'S3 East'}, topics: {done: 0, of: 16}},
    {class: {id: 93, name: 'Term 3 Cohort A'}, topics: {done: 0, of: 6}},
  ],
};

export const lessonsPage = {
  pages: { day: pageOf('day'), week: pageOf('week'), month: pageOf('month'), term: pageOf('term') } satisfies Record<Period, LessonsInput>,
  delivery,
  learners,
};
