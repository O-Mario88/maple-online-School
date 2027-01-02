/** Sample data for My Personalized Learning Plan: the goal, the journey, this week's focus, each subject, advice and what to watch next. Illustrative. */
import type { Href } from 'expo-router';

import type { Picture } from '@/components/picture';
import type { Session } from '@/features/learner/plan/schedule';
import type { IconName } from '@/lib/icons';

import { photos } from './photos';
import { Maple } from '@/constants/maple';

export const learnerPlan = {
  hero: photos.learnerHome['sdash-boy'] as Picture,
  goal: 'UNEB UCE (Lower Secondary)',
  goals: ['UNEB UCE (Lower Secondary)', 'UNEB UACE (S5–S6)', 'UNEB PLE (Primary 7)', 'S5–S6 STEM Combination (PCM/PCB)'],
  level: 'Senior 3 · Uganda CBC',
  target: 'Oct 2027',
  targets: ['Mar 2027', 'Jul 2027', 'Oct 2027', 'Nov 2027'],
  week: 7,
  weeks: 24,
  lengths: [12, 24, 36],
  style: 'Visual + Practice',
  styles: ['Visual + Practice', 'Reading + Practice', 'Listening + Practice', 'Practice first'],
  phases: [
    { title: 'CBC Topic Foundations', from: 1, to: 6, about: 'Master core S3 syllabus topics and Foundation exercises.' },
    { title: 'Activities of Integration & Labs', from: 7, to: 12, about: 'Apply concepts in real-life AoI tasks and practicals.' },
    { title: 'UNEB Construct Practice', from: 13, to: 20, about: 'Attempt UNEB UCE construct papers and Applied questions.' },
    { title: 'Final UCE Readiness', from: 21, to: 24, about: 'Close remaining outcome gaps across every S3–S4 subject.' },
  ],
  /** What reaching the goal takes, in one line. */
  goalNote: 'Follow Uganda CBC 40-minute weekly periods, finish Activities of Integration, and master every syllabus outcome.',
  focus: [
    { id: 'f1', text: 'S3 Maths · Complete 3 lessons on Quadratic Equations', done: true, href: '/learn/lessons?subject=Mathematics' as Href },
    { id: 'f2', text: 'S3 Physics · Watch Linear & Non-Linear Motion (Period 1)', done: false, href: '/learn/lesson?id=vl-p1' as Href },
    { id: 'f3', text: 'S3 Chemistry · Practise 10 Applied items on Acids, Bases & Salts', done: false, href: '/learn/past-papers' as Href },
    { id: 'f4', text: 'S3 English · Submit Formal Writing Activity of Integration', done: false, href: '/learn/assignments' as Href },
  ],
  subjects: [
    { name: 'Mathematics', icon: 'sigma' as IconName, tint: Maple.blue, progress: 0.75, next: 'S3 Topic 12 · Quadratic Equations' },
    { name: 'Physics', icon: 'atom' as IconName, tint: Maple.blue, progress: 0.58, next: 'S3 Topic 1 · Linear and Non-linear Motion' },
    { name: 'Chemistry', icon: 'flask' as IconName, tint: Maple.successText, progress: 0.7, next: 'S3 Topic 2 · Structures and Bonds' },
    { name: 'Biology', icon: 'leaf' as IconName, tint: Maple.successText, progress: 0.88, next: 'S3 Topic 2 · Aerobic and Anaerobic Respiration' },
    { name: 'English', icon: 'book' as IconName, tint: '#DB2777', progress: 0.62, next: 'S3 Topic 4 · Formal Letters & Reports' },
  ],
  /** Video lessons picked for this learner (ids on the Video Lessons page). */
  recommended: ['vl-m4', 'vl-c1', 'vl-p1', 'vl-m6'],
  /** The study schedule: aligned to NCDC 40-minute periods. */
  schedule: [
    { day: 'Mon', items: ['S3 Mathematics · 40 min (Period)', 'S3 Physics · 40 min (Period)'] },
    { day: 'Tue', items: ['S3 Chemistry · 40 min (Period)', 'S3 English · 40 min (Period)'] },
    { day: 'Wed', items: ['Live S3 Maths · 40 min', 'S3 Biology · 40 min (Period)'] },
    { day: 'Thu', items: ['S3 Physics · 40 min (Period)', 'UNEB Chemistry Practice · 40 min'] },
    { day: 'Fri', items: ['S3 English AoI · 40 min', 'S3 Maths Applied Exercise · 40 min'] },
    { day: 'Sat', items: ['CBC Practicals & Project Work · 80 min'] },
    { day: 'Sun', items: ['Review CBC weekly topics & plan next week · 20 min'] },
  ],
  /** The learner's goals on the way to the main goal. */
  milestones: [
    { id: 'g1', title: 'Finish Build Foundations', week: 6, done: true, progress: 1 },
    { id: 'g2', title: 'Score 70% in a Mathematics paper', week: 10, done: false, progress: 0.7 },
    { id: 'g3', title: 'Complete all Physics mechanics lessons', week: 12, done: false, progress: 0 },
    { id: 'g4', title: 'Sit three full mock papers', week: 20, done: false, progress: 0 },
    { id: 'g5', title: 'Final revision of every subject', week: 24, done: false, progress: 0 },
  ],
  /** This week's study sessions (the plan repeats weekly until it's adjusted). */
  sessions: [
    { day: 'Mon', start: '15:00', end: '15:45', subject: 'Mathematics', topic: 'Quadratic equations', kind: 'study' },
    { day: 'Mon', start: '15:45', end: '16:00', subject: '', topic: 'Rest, stretch or take a short walk', kind: 'break' },
    { day: 'Mon', start: '16:00', end: '16:30', subject: 'Physics', topic: 'Motion and forces', kind: 'study' },
    { day: 'Tue', start: '15:00', end: '15:45', subject: 'Chemistry', topic: 'Chemical bonding', kind: 'study' },
    { day: 'Tue', start: '16:30', end: '17:15', subject: 'Mathematics', topic: 'Quadratic equations', kind: 'study' },
    { day: 'Wed', start: '16:00', end: '17:00', subject: 'Mathematics', topic: 'Live class: Algebra', kind: 'study' },
    { day: 'Wed', start: '17:15', end: '17:45', subject: 'Biology', topic: 'Human physiology', kind: 'study' },
    { day: 'Thu', start: '15:00', end: '15:30', subject: 'Physics', topic: 'Forces review', kind: 'study' },
    { day: 'Thu', start: '15:45', end: '16:30', subject: 'Chemistry', topic: 'Past paper questions', kind: 'study' },
    { day: 'Fri', start: '15:00', end: '15:40', subject: 'English', topic: 'Essay writing', kind: 'study' },
    { day: 'Fri', start: '15:50', end: '16:20', subject: 'Biology', topic: 'Cells revision', kind: 'study' },
    { day: 'Sat', start: '09:00', end: '10:00', subject: 'Biology', topic: 'Revision bootcamp', kind: 'study' },
    { day: 'Sat', start: '10:15', end: '11:05', subject: 'English', topic: 'Comprehension practice', kind: 'study' },
  ] as Session[],
  /** Topics taught that no work has been set on, so nothing is known of them. */
  notAssessed: [{ subject: 'Mathematics', topic: 'Matrices' }] as readonly { subject: string; topic: string }[],
  /** What to do next, from the learner's progress. */
  tips: [
    {
      id: 't1',
      title: 'Watch one Physics lesson daily',
      sub: 'Focus on Forces and Motion to build a strong foundation.',
      subject: 'Physics',
      action: 'lesson',
      href: '/learn/lesson?id=vl-p1' as Href,
    },
    {
      id: 't2',
      title: 'Try ten Chemistry past paper questions',
      sub: 'Complete them before Thursday’s session.',
      subject: 'Chemistry',
      action: 'practice',
      href: '/learn/past-papers' as Href,
    },
    {
      id: 't3',
      title: 'Keep Biology on track',
      sub: 'You’re doing well — one review lesson a week is enough.',
      subject: 'Biology',
      action: 'review',
      href: '/learn/lessons?subject=Biology' as Href,
    },
  ] as readonly { id: string; tag?: 'From your teacher' | 'Still know it?' | 'Ready for more'; title: string; sub: string; subject: string; action: 'lesson' | 'practice' | 'review' | 'topic'; href: Href }[],
  /** What each recommended video is for. */
  picks: { 'vl-p1': 'Lessons', 'vl-c1': 'Lessons', 'vl-m4': 'Practice', 'vl-m6': 'Revision' } as Readonly<
    Record<string, 'Lessons' | 'Practice' | 'Revision'>
  >,
  /** Subjects that can join the plan. */
  addable: ['ICT', 'Geography', 'History', 'Agriculture', 'Entrepreneurship'],
};
