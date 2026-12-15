/**
 * Sample data for the learner's live classes hub: aligned to Uganda NCDC Lower Secondary (S3)
 * 40-minute lesson periods, timetable structure, and official syllabus topics.
 */
import type { Engagement } from '@/lib/engagement';
import type { SessionKind } from '@/lib/live-hub';

import { photos } from './photos';

const lh = (n: string): number => photos.liveHub[n];

export type IconKey = 'math' | 'english' | 'science' | 'qa' | 'ict' | 'paper';

export interface HubSession {
  id: string;
  day: string;
  start: string;
  end: string;
  kind: SessionKind;
  title: string;
  /** The phone's shorter title. */
  short: string;
  teacher: string;
  context: string;
  icon: IconKey;
  attended?: boolean;
  recording?: boolean;
  /** The recording's uploader (the teacher), views, rating, likes and comments. */
  replay?: Engagement;
}

const s = (
  id: string,
  day: string,
  start: string,
  end: string,
  kind: SessionKind,
  title: string,
  short: string,
  teacher: string,
  icon: IconKey,
  extra: Partial<HubSession> = {},
): HubSession => ({
  id,
  day,
  start,
  end,
  kind,
  title,
  short,
  teacher,
  context:
    extra.context ??
    (kind === 'school'
      ? 'S3 NCDC · 40-min Period'
      : kind === 'bootcamp'
        ? 'UNEB NCDC Bootcamp'
        : 'Homework Rescue'),
  icon,
  ...extra,
});

const sessions: HubSession[] = [
  s('mon-camp', '2026-10-19', '16:00', '16:40', 'bootcamp', 'S3–S4 Mathematics · UCE Construct Prep', 'UCE Maths Prep', 'Ms. Achieng', 'math', {
    context: 'UNEB UCE Bootcamp · 40 min',
    attended: true,
    recording: true,
    replay: { uploader: 'Ms. Achieng', views: 2_840, rating: 4.9, likes: 412, comments: 63 },
  }),
  s('tue-eng', '2026-10-20', '08:00', '08:40', 'school', 'S3 English · Formal Letters & Reports', 'S3 English · Reports', 'Mr. Okello', 'english', {
    context: 'S3 NCDC · Period 1 (40 min)',
    attended: false,
    recording: true,
    replay: { uploader: 'Mr. Okello', views: 1_190, rating: 4.6, likes: 148, comments: 21 },
  }),
  s('tue-math', '2026-10-20', '08:40', '09:20', 'school', 'S3 Mathematics · Simultaneous Equations', 'S3 Maths · Equations', 'Ms. Achieng', 'math', {
    context: 'S3 NCDC · Period 2 (40 min)',
    attended: true,
    recording: true,
    replay: { uploader: 'Ms. Achieng', views: 1_675, rating: 4.7, likes: 203, comments: 34 },
  }),
  s('wed-math', '2026-10-21', '08:40', '09:20', 'school', 'S3 Mathematics · Quadratic Equations', 'S3 Maths · Quadratics', 'Ms. Achieng', 'math', {
    context: 'S3 NCDC · Period 2 (40 min)',
  }),
  s('wed-eng', '2026-10-21', '10:20', '11:00', 'school', 'S3 English · Comprehension & Summary', 'S3 English · Summary', 'Mr. Okello', 'english', {
    context: 'S3 NCDC · Period 4 (40 min)',
  }),
  s('wed-sci', '2026-10-21', '14:00', '15:20', 'bootcamp', 'S3 Chemistry · Acids, Bases & Salts Lab', 'S3 Chemistry Practical', 'Ms. Nambasa', 'science', {
    context: 'S3 NCDC Double Period (80 min)',
  }),
  s('wed-qa', '2026-10-21', '16:00', '16:40', 'tutor', 'S3 AoI & Topic Q&A: Ask a Teacher', 'NCDC Topic Q&A', 'Multiple Teachers', 'qa', {
    context: 'S3 NCDC Support · 40 min',
  }),
  s('thu-math', '2026-10-22', '08:00', '08:40', 'school', 'S3 Physics · Linear & Non-Linear Motion', 'S3 Physics · Motion', 'Ms. Achieng', 'math', {
    context: 'S3 NCDC · Period 1 (40 min)',
  }),
  s('thu-sci', '2026-10-22', '10:20', '11:00', 'school', 'S3 Biology · Respiration & Gaseous Exchange', 'S3 Biology · Respiration', 'Ms. Nambasa', 'science', {
    context: 'S3 NCDC · Period 4 (40 min)',
  }),
  s('fri-eng', '2026-10-23', '09:20', '10:00', 'school', 'S3 Geography · Map Work & Fieldwork', 'S3 Geography · Map Work', 'Mr. Okello', 'english', {
    context: 'S3 NCDC · Period 3 (40 min)',
  }),
  s('sat-camp', '2026-10-24', '10:00', '11:20', 'bootcamp', 'UNEB UCE Mathematics Construct Clinic', 'UCE Maths Clinic', 'Ms. Achieng', 'math', {
    context: 'UNEB UCE Double Period (80 min)',
  }),
  s('sun-camp', '2026-10-25', '15:00', '15:40', 'bootcamp', 'S3 Mathematics · Activity of Integration Review', 'S3 AoI Review', 'Ms. Achieng', 'math', {
    context: 'S3 NCDC Review · 40 min',
  }),
];

/** Sessions on offer this week that are not in the learner's calendar until they add them. */
const thisWeek: HubSession[] = [
  s('thu-ict', '2026-10-22', '14:40', '15:20', 'school', 'S3 ICT · Electronic Spreadsheets', 'S3 ICT · Spreadsheets', 'Mr. Okello', 'ict', {
    context: 'S3 NCDC Elective · Period 6 (40 min)',
  }),
  s('fri-paper', '2026-10-23', '15:20', '16:00', 'tutor', 'UNEB UCE Paper 1 Walkthrough', 'UCE Paper Walkthrough', 'Ms. Achieng', 'paper', {
    context: 'UNEB UCE Prep · 40 min',
  }),
];

export const liveHub = {
  now: { day: '2026-10-21', time: '09:00' },
  title: 'Live Classes & NCDC Timetable',
  sub: 'Senior 3 Uganda NCDC 40-minute lesson periods, practical double periods, bootcamps and 1-on-1 tutors.',
  phoneSub: 'S3 NCDC 40-min lesson periods and 1-on-1 tutors.',
  hero: lh('hero'),
  nowIcon: lh('now'),
  icons: { math: lh('icon-math'), english: lh('icon-english'), science: lh('icon-science'), qa: lh('icon-qa'), ict: lh('week-1'), paper: lh('week-2') } as Record<IconKey, number>,
  sessions,
  thisWeek,
  liveClasses: [
    { id: 'lc-math', subject: 'S3 Mathematics', title: 'Quadratic Equations (Period 2)', day: '2026-10-21', start: '08:40', end: '09:20', teacher: 'Ms. Achieng', face: lh('face-1'), thumb: lh('class-1'), domain: 'skills' as const },
    { id: 'lc-eng', subject: 'S3 English', title: 'Comprehension & Summary (Period 4)', day: '2026-10-21', start: '10:20', end: '11:00', teacher: 'Mr. Okello', face: lh('face-2'), thumb: lh('class-2'), domain: 'skills' as const },
    { id: 'lc-sci', subject: 'S3 Chemistry', title: 'Acids, Bases & Salts Lab (Double Period)', day: '2026-10-21', start: '14:00', end: '15:20', teacher: 'Ms. Nambasa', face: lh('face-3'), thumb: lh('class-3'), domain: 'knowledge' as const },
    { id: 'lc-tips', subject: 'S3 Biology', title: 'Respiration & Gaseous Exchange', day: '2026-10-22', start: '10:20', end: '11:00', teacher: 'Mr. Tumusiime', face: lh('face-4'), thumb: lh('class-4'), domain: 'knowledge' as const },
  ],
  tutors: [
    { id: 't-achieng', name: 'Ms. Achieng', subject: 'Mathematics', short: 'Math', rating: 4.9, reviews: 320, levels: 'P4–S4 (NCDC)', priceUGX: 8000, photo: lh('tutor-1'), icon: 'math' as IconKey },
    { id: 't-okello', name: 'Mr. Okello', subject: 'Biology & Chemistry', short: 'Science', rating: 4.8, reviews: 274, levels: 'S1–S6 (NCDC)', priceUGX: 8000, photo: lh('tutor-2'), icon: 'science' as IconKey },
    { id: 't-nambasa', name: 'Ms. Nambasa', subject: 'English', short: 'English', rating: 4.9, reviews: 198, levels: 'P4–S4 (NCDC)', priceUGX: 8000, photo: lh('tutor-3'), icon: 'english' as IconKey },
    { id: 't-mugisha', name: 'Mr. Mugisha', subject: 'ICT', short: 'ICT', rating: 4.7, reviews: 156, levels: 'S1–S6 (NCDC)', priceUGX: 10000, photo: lh('tutor-4'), icon: 'ict' as IconKey },
  ],
  sessionMinutes: 15,
  walletUGX: 42000,
  bootcamps: [
    { id: 'b-maths', title: 'UNEB UCE Mathematics Construct Prep', status: 'Ongoing', done: 8, total: 12, icon: lh('camp-1'), slug: 'p7-maths-revision-bootcamp' },
    { id: 'b-science', title: 'NCDC S3–S4 Science Practical Skills', starts: 'Starts 2 Nov 2026', meta: '12 double periods • Lab evidence', icon: lh('camp-2'), slug: 'p7-maths-revision-bootcamp' },
  ],
};
