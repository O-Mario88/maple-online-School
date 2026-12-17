/** Sample data for the course studio reference: an O-Level Mathematics course built from Maple's curriculum. */
import type { Picture } from '@/components/picture';
import type { IconName } from '@/lib/icons';
import type { TeacherDest } from '@/lib/teacher-home';

import { STUDIO_FRAME, STUDIO_PROMO } from '@/features/teacher/studio/studio-frame';

import { photos } from './photos';

const p = photos.studio;

export type { SourceKey } from '@/features/teacher/studio/studio-frame';
export type LevelTone = 'green' | 'blue' | 'purple';

export interface StudioLesson {
  title: string;
  kind: string;
  minutes: number;
  /** The lesson's check questions, where they are known (real builds). */
  questions?: number;
}

export interface StudioQuiz {
  kind: string;
  marks: string;
  question: string;
  options: string[];
  answer: number;
}

export interface StudioLevel {
  name: string;
  tag: string;
  tone: LevelTone;
  lessons: number;
  quizzes: number;
  items: StudioLesson[];
}

export const studioNew = {
  /** The page's words and build steps, the same as a real build's. */
  words: STUDIO_FRAME.words,
  sources: STUDIO_FRAME.sources,
  sampleFile: 'O-Level Mathematics syllabus (Cambridge 4024).pdf',
  supported: STUDIO_FRAME.supported,
  linkSources: STUDIO_FRAME.linkSources,
  steps: STUDIO_FRAME.steps,
  course: {
    title: 'O-Level Mathematics',
    status: 'Draft',
    description: 'Complete syllabus with interactive lessons, past paper practice, quizzes and competency tracking.',
    lessons: 32,
    board: 'O-Level (Cambridge)',
    subject: 'Mathematics',
    cover: p.cover as Picture,
  },
  objectives: [
    'Understand and apply key mathematical concepts',
    'Solve examination-style questions',
    'Develop problem-solving and reasoning skills',
    'Build confidence through guided practice',
  ],
  levels: [
    {
      name: 'Level 1: Foundation',
      tag: 'Beginner',
      tone: 'green',
      lessons: 10,
      quizzes: 8,
      items: [
        { title: 'Number Systems and Place Value', kind: 'Video + Quiz', minutes: 25 },
        { title: 'Four Operations', kind: 'Video + Practice', minutes: 30 },
        { title: 'Fractions, Decimals and Percentages', kind: 'Video + Quiz', minutes: 35 },
      ],
    },
    {
      name: 'Level 2: Core Concepts',
      tag: 'Intermediate',
      tone: 'blue',
      lessons: 12,
      quizzes: 10,
      items: [
        { title: 'Algebraic Expressions', kind: 'Video + Quiz', minutes: 35 },
        { title: 'Equations and Inequalities', kind: 'Video + Practice', minutes: 40 },
        { title: 'Functions', kind: 'Video + Quiz', minutes: 30 },
      ],
    },
    {
      name: 'Level 3: Exam Mastery',
      tag: 'Advanced',
      tone: 'purple',
      lessons: 10,
      quizzes: 6,
      items: [
        { title: 'Graphs and Coordinate Geometry', kind: 'Video + Quiz', minutes: 40 },
        { title: 'Trigonometry', kind: 'Video + Practice', minutes: 45 },
        { title: 'Past Paper Practice and Exam Strategies', kind: 'Past Papers + Quiz', minutes: 60 },
      ],
    },
  ] as StudioLevel[],
  lesson: { title: '3.1 Fractions, Decimals and Percentages', length: '12:35', video: p.video as Picture },
  quiz: { kind: 'Multiple Choice', marks: '1 mark', question: 'Convert ¾ to a percentage.', options: ['25%', '50%', '75%', '100%'], answer: 2 } as StudioQuiz | null,
  competencies: [
    { code: 'MA.N1', name: 'Number sense and place value', level: 1 },
    { code: 'MA.N2', name: 'Fractions, decimals and percentages', level: 1 },
    { code: 'MA.A1', name: 'Algebraic manipulation', level: 2 },
    { code: 'MA.A2', name: 'Solving equations and inequalities', level: 2 },
    { code: 'MA.F1', name: 'Functions and their graphs', level: 2 },
    { code: 'MA.G1', name: 'Coordinate geometry', level: 3 },
    { code: 'MA.T1', name: 'Trigonometry', level: 3 },
    { code: 'MA.E1', name: 'Exam technique and timing', level: 3 },
  ] as { code: string; name: string; level: number }[],
  resources: [
    { title: 'O-Level Mathematics syllabus (Cambridge 4024).pdf', detail: 'Source file · 48 pages', icon: 'notes' },
    { title: 'Past paper 2023, Paper 1', detail: 'Matched to Level 3 · 25 questions', icon: 'clipboard' },
    { title: 'Fractions worksheet', detail: 'Matched to Level 1 · printable', icon: 'notes' },
    { title: 'Algebra revision notes', detail: 'Generated · 6 pages', icon: 'book' },
  ] as { title: string; detail: string; icon: IconName }[],
  settings: STUDIO_FRAME.settings,
  /** Where the subject builder opens the subject. */
  editTo: '/teach/course-editor' as TeacherDest,
  nav: STUDIO_FRAME.nav,
  // Templates are the teacher's own subjects, as a real build lists them.
  templates: [
    { title: 'Mathematics S3', detail: '6 topics · three levels · your class', key: '2:13' },
  ] as { title: string; detail: string; key?: string }[],
  promo: STUDIO_PROMO,
  /** Step 1's subject-and-class choice: the subjects the design teacher can build from, her own class first. */
  subjects: [
    { key: '2:13', label: 'Mathematics · S3 (your class)' },
    { key: '2:10', label: 'Mathematics · P7' },
    { key: '2:11', label: 'Mathematics · S1' },
    { key: '9:13', label: 'Biology · S3' },
    { key: '10:13', label: 'Chemistry · S3' },
    { key: '1:13', label: 'English · S3' },
    { key: '11:13', label: 'Physics · S3' },
  ] as { key: string; label: string }[],
};

export type StudioNew = typeof studioNew;
