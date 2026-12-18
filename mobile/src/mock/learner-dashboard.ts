/**
 * The learner home redesign's sample (Dec 2026, desktop and phone references): Daniel's Wednesday,
 * 16 December. The design database seeds the same learner from it (api cmd/seed-design/learnerhome.go).
 * It summarises his other pages: the work, its counts and the marked work are the Assignments list's
 * (learner.assignments), the term average is his subjects' marks, and the next live class and the week's
 * classes are his Live Classes timetable's.
 */
import type { LearnerDashboard } from '@/features/learner/home/dashboard';

import { photos } from './photos';

const p = photos.learnerDashboard;

export const learnerDashboard: LearnerDashboard = {
  date: 'WEDNESDAY, 16 DECEMBER',
  greeting: 'Good morning, Daniel',
  hero: p.hero,
  progress: 88,
  progressDelta: '+4% this week',
  toDo: 5,
  marked: 12,
  upcoming: 3,
  work: [
    { id: 'a1', title: 'S3 Linear Motion — Applied Exercise', due: 'Due tomorrow, 08:00', state: 'todo', href: '/learn/assignments' },
    { id: 'a7', title: 'Algebra Worksheet', due: 'Due Fri 18 Dec', state: 'todo', href: '/learn/assignments' },
    { id: 'a5', title: 'S3 Quadratic Equations — Activity of Integration', due: 'Due Fri 18 Dec', state: 'todo', href: '/learn/assignments' },
  ],
  live: { title: 'Linear & Non-Linear Motion', day: 'Thu 17 Dec', time: '08:00 – 08:40', teacher: 'Ms. Achieng', joinable: false, session: null },
  liveArt: p.live,
  subjects: [
    { subject: 'Mathematics', score: 92 },
    { subject: 'Biology', score: 90 },
    { subject: 'Chemistry', score: 88 },
    { subject: 'Geography', score: 87 },
    { subject: 'Physics', score: 86 },
    { subject: 'English', score: 84 },
  ],
  reading: { title: 'Our Changing Earth', subject: 'Geography', topic: 'Chapter 3', percent: 65, cover: p.earth, href: '/learn/library' },
  goal: 90,
  streak: { days: 8, today: true },
  notices: [
    { id: 'n1', title: 'End of Term Assessments', detail: 'Schedule now available', ago: '2h ago', icon: 'calendar', href: '/inbox' },
    { id: 'n2', title: 'Career Talk: STEM Opportunities', detail: 'This Friday at 4:00 PM', ago: '1d ago', icon: 'cap', href: '/inbox' },
    { id: 'n3', title: 'New Books in the Library', detail: 'Check out the latest additions', ago: '2d ago', icon: 'info', href: '/inbox' },
  ],
  recorded: [
    { id: 'r1', title: 'Solving Quadratic Equations', subject: 'Mathematics', level: 'S3', length: '12:40', picture: p.recMaths, href: '/learn/lessons' },
    { id: 'r2', title: 'Human Cell Structure', subject: 'Biology', level: 'S3', length: '22:10', picture: p.recBiology, href: '/learn/lessons' },
    { id: 'r3', title: 'Acids, Bases and Salts', subject: 'Chemistry', level: 'S3', length: '24:00', picture: p.recChemistry, href: '/learn/lessons' },
  ],
  workArt: p.books,
  achievement: { title: 'Maths Mastery', detail: 'Completed 5 maths lessons' },
};
