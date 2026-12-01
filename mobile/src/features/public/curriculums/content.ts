import type { IconName } from '@/lib/icons';

/**
 * The public Curriculums page's words and links. It is marketing copy, not sample data, so it
 * ships in every build: a visitor on the real site sees the same page as the design.
 */

export const CURRICULUMS_HERO = {
  eyebrow: 'Curriculums',
  /** The headline; `accent` finishes it in gold italic. */
  title: 'Lessons mapped to the curriculum',
  accent: 'you sit',
  sub: 'Every lesson, quiz and past paper on Maple is tagged to its exam board, so learners study exactly what they will be tested on.',
  promise: 'Exam-focused. Board-aligned. Always up to date.',
  find: { label: 'Find your subject', href: '/explore' },
  watch: 'Watch how it works',
} as const;

export interface Board {
  icon: IconName;
  title: string;
  body: string;
  href: string;
  link: string;
}

export const BOARDS_INTRO = {
  title: 'Boards we teach',
  sub: 'Trusted curricula from leading exam boards, with complete coverage and exam-ready resources.',
} as const;

export const BOARDS: readonly Board[] = [
  { icon: 'layers', title: 'UNEB (Uganda)', body: 'PLE, UCE and UACE, including the new lower secondary competency-based curriculum.', href: '/explore?q=UNEB', link: 'UNEB subjects' },
  { icon: 'cap', title: 'KCSE and CBC (Kenya)', body: 'Form 1 to Form 4 for KCSE, and junior school learning areas for CBC.', href: '/explore?q=KCSE', link: 'KCSE subjects' },
  { icon: 'book', title: 'WAEC (West Africa)', body: 'WASSCE revision for SS1 to SS3 with past papers and marking schemes.', href: '/explore?q=WAEC', link: 'WAEC subjects' },
  { icon: 'globe', title: 'Cambridge IGCSE and A Level', body: 'International syllabuses with past-paper practice and practical support for sciences.', href: '/explore?q=Cambridge', link: 'Cambridge subjects' },
];

export const STEPS_TITLE = 'How we keep lessons aligned';

export const STEPS: readonly { icon: IconName; title: string; body: string }[] = [
  { icon: 'target', title: 'Mapped topic by topic', body: 'Each lesson is linked to a syllabus outcome, so progress shows real coverage of the syllabus.' },
  { icon: 'calendar', title: 'Updated with the syllabus', body: 'Teachers review lessons when a board updates its syllabus or publishes a new paper.' },
  { icon: 'chart', title: 'Practised the exam way', body: 'Quizzes use the question styles and marking of the real exam.' },
];

/** "Watch how it works": one lesson followed from the board's syllabus to exam practice. */
export const SCENES: readonly { icon: IconName; title: string; body: string; example: string }[] = [
  {
    icon: 'layers',
    title: 'Pick your board and class',
    body: 'Tell Maple whether you sit UNEB, KCSE, WAEC or Cambridge, and your class. Every subject list after that is your syllabus, nothing else.',
    example: 'UNEB · Senior 2 · Biology',
  },
  {
    icon: 'target',
    title: 'Every lesson names its syllabus outcome',
    body: 'Each lesson shows the outcome it teaches, so a learner, a parent or a teacher can see exactly how much of the syllabus is covered.',
    example: 'Outcome 2.3: explain how plants make food',
  },
  {
    icon: 'chart',
    title: 'Practise in the exam’s own style',
    body: 'Quizzes and past papers use the board’s question styles and marking, and the marks feed the learner’s progress for that outcome.',
    example: 'Past paper question, marked the UNEB way',
  },
];

/** How long each scene plays before the next, unless the viewer is driving. */
export const SCENE_MS = 6000;

/** The scene after this one, or null on the last (the walkthrough stops; it doesn't loop). */
export function nextScene(index: number, count: number): number | null {
  return index + 1 < count ? index + 1 : null;
}
