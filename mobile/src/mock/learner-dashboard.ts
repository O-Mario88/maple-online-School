/**
 * The learner home redesign's sample (Dec 2026, desktop and phone references): Daniel's Wednesday,
 * 2 December. The design database seeds the same learner from it (api cmd/seed-design/learnerhome.go).
 */
import type { LearnerDashboard } from '@/features/learner/home/dashboard';

import { photos } from './photos';

const p = photos.learnerDashboard;

export const learnerDashboard: LearnerDashboard = {
  date: 'WEDNESDAY, 2 DECEMBER',
  greeting: 'Good morning, Daniel',
  hero: p.hero,
  progress: 89,
  progressDelta: '+4% this week',
  toDo: 2,
  marked: 12,
  upcoming: 15,
  work: [
    { id: 'w1', title: 'Algebra Worksheet', due: 'Due Fri, 4 Dec', state: 'todo', href: '/learn/assignments' },
    { id: 'w2', title: 'Science Lab Report', due: 'Due Sat, 5 Dec', state: 'todo', href: '/learn/assignments' },
    { id: 'w3', title: 'Quadratic Equations – Problem Set 2', due: null, state: 'submitted', href: '/learn/assignments' },
  ],
  live: { title: 'Fractions and Decimals', day: 'Wed, 2 Dec', time: '09:00 – 10:00', teacher: 'Ms. Achieng', joinable: true, session: null },
  liveArt: p.live,
  subjects: [
    { subject: 'Mathematics', score: 92 },
    { subject: 'Physics', score: 86 },
    { subject: 'Chemistry', score: 88 },
    { subject: 'Biology', score: 90 },
    { subject: 'English', score: 84 },
    { subject: 'Geography', score: 87 },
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
    { id: 'r1', title: 'The Pythagorean Theorem', subject: 'Mathematics', level: 'S3', length: '18:24', picture: p.recMaths, href: '/learn/lessons' },
    { id: 'r2', title: 'Human Cell Structure', subject: 'Biology', level: 'S3', length: '22:10', picture: p.recBiology, href: '/learn/lessons' },
    { id: 'r3', title: 'Acids, Bases and Salts', subject: 'Chemistry', level: 'S3', length: '16:37', picture: p.recChemistry, href: '/learn/lessons' },
  ],
  workArt: p.books,
  achievement: { title: 'Maths Mastery', detail: 'Completed 5 maths lessons' },
};
