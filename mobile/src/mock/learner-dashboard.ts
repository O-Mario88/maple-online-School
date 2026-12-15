/**
 * The learner home redesign's sample (Dec 2026, desktop and phone references): Daniel's Senior 3
 * Uganda NCDC Lower Secondary dashboard. Consistently aligned to S3 NCDC subjects, 40-min periods,
 * and syllabus topic coverage.
 */
import type { LearnerDashboard } from '@/features/learner/home/dashboard';

import { photos } from './photos';

const p = photos.learnerDashboard;

export const learnerDashboard: LearnerDashboard = {
  date: 'WEDNESDAY, 2 DECEMBER',
  classLabel: 'SENIOR 3 · LOWER SECONDARY · UGANDA NCDC',
  coverageSummary: '32 of 47 Senior 3 NCDC syllabus topics covered · Term 3',
  greeting: 'Good morning, Daniel',
  hero: p.hero,
  progress: 89,
  progressDelta: '32/47 NCDC topics',
  toDo: 2,
  marked: 12,
  upcoming: 15,
  work: [
    { id: 'w1', title: 'S3 Maths · Quadratic Equations (Activity of Integration)', due: 'Due Fri, 4 Dec', state: 'todo', href: '/learn/assignments' },
    { id: 'w2', title: 'S3 Biology · Respiration Practical Report', due: 'Due Sat, 5 Dec', state: 'todo', href: '/learn/assignments' },
    { id: 'w3', title: 'S3 Chemistry · Acids, Bases & Salts (Applied Exercise)', due: null, state: 'submitted', href: '/learn/assignments' },
  ],
  live: { title: 'S3 Mathematics · Quadratic Equations', day: 'Wed, 2 Dec · Period 2', time: '08:40 – 09:20 (40 min)', teacher: 'Ms. Achieng', joinable: true, session: null },
  liveArt: p.live,
  subjects: [
    { subject: 'Mathematics', score: 92, topicsDone: 6, topicsTotal: 9 },
    { subject: 'Physics', score: 86, topicsDone: 5, topicsTotal: 8 },
    { subject: 'Chemistry', score: 88, topicsDone: 4, topicsTotal: 6 },
    { subject: 'Biology', score: 90, topicsDone: 6, topicsTotal: 9 },
    { subject: 'English', score: 84, topicsDone: 5, topicsTotal: 7 },
    { subject: 'Geography', score: 87, topicsDone: 6, topicsTotal: 8 },
  ],
  reading: { title: 'Map Work & Relief in East Africa', subject: 'S3 Geography', topic: 'Topic 4 · Fieldwork', percent: 65, cover: p.earth, href: '/learn/library' },
  goal: 90,
  streak: { days: 8, today: true },
  notices: [
    { id: 'n1', title: 'S3 End-of-Term Assessments', detail: 'NCDC AoI & exam timetable ready', ago: '2h ago', icon: 'calendar', href: '/inbox' },
    { id: 'n2', title: 'Career Talk: S5–S6 STEM Combinations', detail: 'PCM, PCB & BCM guidance this Friday', ago: '1d ago', icon: 'cap', href: '/inbox' },
    { id: 'n3', title: 'NCDC S3 Library Books Updated', detail: 'New Biology & Chemistry guides added', ago: '2d ago', icon: 'info', href: '/inbox' },
  ],
  recorded: [
    { id: 'r1', title: 'Quadratic Equations & Graphs', subject: 'Mathematics', level: 'S3', length: '18:24', picture: p.recMaths, href: '/learn/lessons' },
    { id: 'r2', title: 'Respiration & Gaseous Exchange', subject: 'Biology', level: 'S3', length: '22:10', picture: p.recBiology, href: '/learn/lessons' },
    { id: 'r3', title: 'Acids, Bases and Salts', subject: 'Chemistry', level: 'S3', length: '16:37', picture: p.recChemistry, href: '/learn/lessons' },
  ],
  workArt: p.books,
  achievement: { title: 'S3 Maths Syllabus Progress', detail: 'Completed 6 of 9 NCDC topics' },
};
