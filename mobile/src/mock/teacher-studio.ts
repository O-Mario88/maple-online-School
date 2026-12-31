/** Sample data for the course studio reference: an O-Level Mathematics course built from Maple's curriculum. */
import type { Picture } from '@/components/picture';
import type { IconName } from '@/lib/icons';
import type { TeacherDest } from '@/lib/teacher-home';

import { STUDIO_FRAME, STUDIO_PROMO } from '@/features/teacher/studio/studio-frame';

import { photos } from './photos';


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
  // The draft Studio reviews is the teacher's newest course, the one the Course editor opens: Sarah's O-Level
  // Mathematics (mock/teacher-course.ts), as the seed stores it. A level lists its first three lessons.
  course: {
    title: 'O-Level Mathematics',
    status: 'Draft',
    description: 'Complete syllabus with interactive lessons, past paper practice, quizzes and competency tracking.',
    lessons: 28,
    board: 'O-Level (Cambridge)',
    subject: 'Mathematics',
    cover: photos.courseBuilder.thumb as Picture,
  },
  objectives: [
    'Read and write whole numbers up to millions',
    'State the value of each digit in a number',
    'Round numbers to the nearest 10, 100 and 1,000',
    'Use rounding to estimate answers',
  ],
  levels: [
    {
      name: 'Number Systems',
      tag: 'Beginner',
      tone: 'green',
      lessons: 8,
      quizzes: 2,
      items: [
        { title: 'Place Value and Rounding', kind: 'Video + Quiz', minutes: 12 },
        { title: 'Factors and Multiples', kind: 'Video', minutes: 25 },
        { title: 'Prime Numbers', kind: 'Video', minutes: 20 },
      ],
    },
    {
      name: 'Algebra',
      tag: 'Intermediate',
      tone: 'blue',
      lessons: 10,
      quizzes: 1,
      items: [
        { title: 'Algebraic Expressions', kind: 'Video', minutes: 30 },
        { title: 'Expanding Brackets', kind: 'Video', minutes: 25 },
        { title: 'Factorisation', kind: 'Video', minutes: 35 },
      ],
    },
    {
      name: 'Graphs and Geometry',
      tag: 'Advanced',
      tone: 'purple',
      lessons: 10,
      quizzes: 1,
      items: [
        { title: 'Coordinates', kind: 'Video', minutes: 25 },
        { title: 'Straight-Line Graphs', kind: 'Video', minutes: 30 },
        { title: 'Quadratic Graphs', kind: 'Video', minutes: 35 },
      ],
    },
  ] as StudioLevel[],
  // Its first video, by its poster, and its first question (a short answer, shown with its answer).
  lesson: { title: 'Place Value and Rounding', length: '12:35', video: photos.courseBuilder.video as Picture, preview: undefined as TeacherDest | undefined },
  quiz: { kind: 'Short Answer', marks: '1 mark', question: 'What is the value of 7 in 347,892?', options: ['7,000'], answer: 0 } as StudioQuiz | null,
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
  // The course's listed files, as the Course editor's Resources & Downloads stores them.
  resources: [
    { title: 'Place Value Worksheet.pdf', detail: 'PDF · 245 KB', icon: 'notes' },
    { title: 'Factors and Multiples practice.pdf', detail: 'PDF · 310 KB', icon: 'notes' },
    { title: 'Number Systems revision notes.pdf', detail: 'PDF · 1.2 MB', icon: 'notes' },
    { title: 'Past paper 2023, Paper 1.pdf', detail: 'PDF · 880 KB', icon: 'notes' },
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
