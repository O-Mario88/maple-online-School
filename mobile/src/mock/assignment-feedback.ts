/** Sample data for the learner Assignment Feedback page ("Forces in motion", approved 20 Dec 2026). */
import { photos } from './photos';

const f = (n: string): number => photos.feedback[n];

export interface PracticeQuestionItem {
  readonly text: string;
  readonly options: readonly string[];
  readonly answer: number;
  readonly explanation?: string;
  readonly skillGroup?: string;
}

export interface PracticeResultState {
  readonly correct: number;
  readonly total: number;
  readonly picks: readonly (number | null)[];
  readonly completedAt?: string;
}

export const assignmentFeedback = {
  id: 'm7',
  crumbs: ['Assignments', 'Physics'],
  phoneCrumbs: ['Assignments', 'Physics'],
  title: 'Forces in motion',
  sub: 'S3 · Physics',
  submitted: 'Submitted Mon',
  graded: 'Marked Wed',
  kind: 'Activity of Integration',
  scoreObtained: 18,
  scoreMax: 20,
  raceMaxPerCriterion: 5,
  cbcLevel: 'CBC · Exceeding expectations',
  verdict: 'Excellent work',
  verdictText: 'One skill to revisit · Accuracy',
  revisitSkill: 'One skill to revisit · Accuracy',
  correctionFormula: 'a = F / m = 36 N / 4 kg = 9 m/s²',
  race: { relevance: 5, accuracy: 3, coherence: 5, excellence: 5 },
  raceNotes: {
    relevance: "Correct application of Newton's law",
    accuracy: 'Review acceleration units',
    coherence: 'Logical sequence of steps',
    excellence: 'Clear explanation',
  },
  skillsSeen: [
    { key: 'problem-solving', label: 'Problem solving', icon: 'settings', id: 3 as const },
    { key: 'si-units', label: 'SI units', icon: 'ruler', id: 2 as const },
  ],
  valuesSeen: ['Precision', 'Scientific rigour'],
  teacher: {
    name: 'Grace Namusoke',
    role: 'Physics teacher · Wed',
    country: 'Uganda',
    verified: true,
    graded: 'Marked Wed',
    phoneGraded: 'Marked Wed',
    photo: f('teacher'),
    voiceSeconds: 42,
    comment: 'Your method is correct. Check the units of acceleration. Velocity changes every second, so the unit is m/s².',
  },
  pages: [
    { image: f('page-1'), thumb: f('thumb-1'), note: null },
    { image: f('page-2'), thumb: f('thumb-2'), note: 'Page 2 · Q2 free-body diagram and net force workings' },
    { image: f('page-3'), thumb: f('thumb-3'), note: "Page 3 · Q3 Newton's second law & SI units explanation" },
  ],
  video: {
    title: 'Video walkthrough',
    subtitle: 'A step-by-step explanation of the solution, including the correct units and common mistakes to avoid.',
    frame: f('video'),
    seconds: 260,
    chapters: [
      { at: 0, title: 'Setting out your solution' },
      { at: 72, title: 'Dividing force by mass' },
      { at: 156, title: 'Checking SI units' },
    ],
    transcript: [
      { at: 0, text: 'Start by listing the given values clearly: force F = 36 N and mass m = 4 kg.' },
      { at: 72, text: "Apply Newton's second law F = ma, rearrange to a = F / m, and divide 36 by 4 to get 9." },
      { at: 156, text: 'Check your SI units carefully: velocity changes every second, so acceleration is in m/s², not m/s.' },
    ],
  },
  nextStepsSummary: 'Units of acceleration',
  next: [
    { key: 'practice', title: 'Units of acceleration', sub: '5 questions · Accuracy', action: 'Start practice', icon: f('next-practice') },
    { key: 'chat', title: 'Open chat', sub: 'Ask Grace Namusoke a follow-up question', action: 'Open chat', icon: f('next-chat') },
    { key: 'tutor', title: 'Book live class', sub: 'Join a live Physics revision session', action: 'Book live class', icon: f('next-tutor') },
  ],
  practice: [
    {
      text: 'What is the correct SI unit for acceleration?',
      options: ['m/s', 'm/s²', 'N·m', 'kg·m/s'],
      answer: 1,
      explanation: 'Correct. Acceleration measures change in velocity (m/s) per second, giving metres per second squared (m/s²).',
      skillGroup: 'Acceleration units',
    },
    {
      text: 'A cart gains 6 m/s of speed in 2 seconds. What is its average acceleration?',
      options: ['3 m/s', '3 m/s²', '12 m/s²', '6 m/s²'],
      answer: 1,
      explanation: 'Correct. Divide the change in velocity by elapsed time. The units are metres per second squared.',
      skillGroup: 'Acceleration units',
    },
    {
      text: 'A net force of 24 N acts on a 6 kg trolley. What is its acceleration?',
      options: ['4 m/s', '4 m/s²', '144 m/s²', '0.25 m/s²'],
      answer: 1,
      explanation: 'Correct. Using a = F / m = 24 N / 6 kg = 4 m/s².',
      skillGroup: 'Acceleration units',
    },
    {
      text: 'A cyclist speeds up by 12 m/s over 1 minute. What is the acceleration?',
      options: ['12 m/s²', '0.2 m/s²', '2 m/s²', '0.2 m/s'],
      answer: 1,
      explanation: 'Convert minutes to seconds before calculating acceleration: 1 minute = 60 s, so a = 12 / 60 = 0.2 m/s².',
      skillGroup: 'Converting time units',
    },
    {
      text: 'A bus accelerates from rest to 18 m/s in half a minute. What is its acceleration?',
      options: ['36 m/s²', '0.6 m/s²', '0.6 m/s', '9 m/s²'],
      answer: 1,
      explanation: 'Convert half a minute to 30 seconds first: a = 18 / 30 = 0.6 m/s².',
      skillGroup: 'Converting time units',
    },
  ] as readonly PracticeQuestionItem[],
  practiceResult: null as PracticeResultState | null,
};
