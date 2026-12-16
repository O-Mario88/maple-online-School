/** Sample data for the AI course studio reference: an O-Level Mathematics course built from a syllabus. */
import type { Picture } from '@/components/picture';
import type { IconName } from '@/lib/icons';
import type { TeacherDest } from '@/lib/teacher-home';

import { STUDIO_FRAME } from '@/features/teacher/studio/studio-frame';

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
  /** The page's words: the sample's describe its AI; real builds say what they do. */
  words: {
    sideTitle: 'AI Subject Studio',
    title: 'Create a New Subject with AI',
    subtitle: 'Upload your content or paste a link and let AI build a complete, interactive subject in 60 seconds.',
    how: [
      'Add your content: a syllabus, worksheet, past paper, playlist or class link.',
      'The AI reads it and builds three levels of lessons, quizzes and competency tags in about a minute.',
      'Check everything, change what you like, then publish. Nothing goes live until you say so.',
    ],
    phoneTitle: 'AI Subject Studio',
    phoneSub: 'Turn any content into an interactive subject in 60 seconds.',
    processing: 'AI Processing',
    processingSub: 'Our AI analyses your content and generates a complete subject.',
    building: 'Building your subject…',
    buildingSub: 'This takes about a minute.',
    done: 'Subject generated in 60 seconds!',
    reviewWaiting: 'Your subject appears here as soon as AI processing finishes.',
    reviewDone: 'Your subject has been generated. You can edit the content, quizzes, and settings before publishing.',
    search: 'Search documents, topics, or subjects...',
    /** Whether each processing step shows the seconds it took. */
    times: true,
  },
  sources: STUDIO_FRAME.sources,
  sampleFile: 'O-Level Mathematics syllabus (Cambridge 4024).pdf',
  supported: STUDIO_FRAME.supported,
  linkSources: STUDIO_FRAME.linkSources,
  steps: [
    { label: 'Reading and analysing content...', phone: 'Analysing content...', at: 2 },
    { label: 'Identifying key topics and competencies...', phone: 'Identifying key topics...', at: 8 },
    { label: 'Generating 3-level subject structure...', phone: 'Generating subject structure...', at: 18 },
    { label: 'Creating interactive quizzes...', phone: 'Creating quizzes...', at: 32 },
    { label: 'Adding learning objectives and tags...', phone: 'Adding competency tags...', at: 45 },
    { label: 'Almost ready...', phone: 'Done!', at: 58 },
  ],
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
  templates: [
    { title: 'Past-paper bootcamp', detail: '4 weeks · timed papers with walkthroughs' },
    { title: 'Full-term syllabus subject', detail: '3 levels · lessons, quizzes and tags' },
    { title: 'Revision sprint', detail: '10 short lessons · daily quizzes' },
  ] as { title: string; detail: string; key?: string }[],
  promo: {
    title: 'Turn any content\ninto an interactive\ncourse in 60 seconds.',
    points: ['PDF, Word, PPT, Images', 'Past papers & worksheets', 'YouTube playlists', 'Google Classroom links', 'Auto quizzes & tags'],
    robot: STUDIO_FRAME.robot,
    spark: STUDIO_FRAME.spark,
  },
};

export type StudioNew = typeof studioNew;
