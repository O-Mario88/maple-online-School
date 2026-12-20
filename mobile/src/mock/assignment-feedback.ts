/** Sample data for the learner Assignment Feedback page ("Forces in motion", approved 20 Dec 2026). */
import { photos } from './photos';

const f = (n: string): number => photos.feedback[n];

export const assignmentFeedback = {
  id: 'm7',
  crumbs: ['Assignments', 'Physics', 'Feedback'],
  phoneCrumbs: ['Assignments', 'Physics', 'Feedback'],
  title: 'Forces in motion',
  submitted: 'Submitted Mon',
  graded: 'Marked Wed',
  kind: 'Activity of Integration',
  scoreObtained: 18,
  scoreMax: 20,
  raceMaxPerCriterion: 5,
  cbcLevel: 'CBC: Exceeding Expectations',
  verdict: 'Excellent work',
  verdictText: 'A strong and well-structured response. Your reasoning is clear and your calculations are mostly correct.',
  race: { relevance: 5, accuracy: 3, coherence: 5, excellence: 5 },
  raceNotes: {
    relevance: 'Fully addresses the question and applies the concept of force and acceleration appropriately.',
    accuracy: 'Main method is correct, but there is a units error in the acceleration value.',
    coherence: 'Logical, step-by-step presentation that is easy to follow.',
    excellence: "Shows strong understanding and good application of Newton's second law (F = ma).",
  },
  skillsSeen: [
    { key: 'newtons-laws', label: "Newton's laws", icon: 'flask', id: 3 as const },
    { key: 'force-calc', label: 'Force calculations', icon: 'grid', id: 3 as const },
    { key: 'units-si', label: 'Units & SI', icon: 'ruler', id: 2 as const },
    { key: 'problem-solving', label: 'Problem solving', icon: 'settings', id: 3 as const },
  ],
  valuesSeen: ['Precision', 'Scientific rigour'],
  teacher: {
    name: 'Grace Namusoke',
    role: 'Physics Teacher · Maple Online School',
    country: 'Uganda',
    verified: true,
    graded: 'Marked Wed',
    phoneGraded: 'Marked Wed',
    photo: f('teacher'),
    voiceSeconds: 42,
    comment:
      'Well done! Your application of F = ma is mostly correct and your working is clear. The only improvement needed is the units of acceleration: use m/s² (metres per second squared) instead of m/s. Always include the correct SI units in your final answer.',
  },
  pages: [
    { image: f('page-1'), thumb: f('thumb-1'), note: null },
    { image: f('page-2'), thumb: f('thumb-2'), note: 'Page 2 • Q2 free-body diagram and net force workings' },
    { image: f('page-3'), thumb: f('thumb-3'), note: "Page 3 • Q3 Newton's second law & SI units explanation" },
  ],
  video: {
    title: 'Video walkthrough',
    subtitle: 'A step-by-step explanation of the solution, including the correct units and common mistakes to avoid.',
    frame: f('video'),
    seconds: 318,
    chapters: [
      { at: 0, title: 'Overview of Newton’s second law (F = ma)' },
      { at: 64, title: 'Question 1 – Calculating acceleration from 36 N and 4 kg' },
      { at: 148, title: 'Why acceleration uses m/s² instead of m/s' },
      { at: 224, title: 'Checking SI units across force, mass and acceleration' },
      { at: 278, title: 'Summary & next remedial practice steps' },
    ],
    transcript: [
      { at: 0, text: 'Hello Daniel, excellent work on Forces in motion. Your setup of F = ma is clear and well structured.' },
      { at: 64, text: 'In question 1, you listed F = 36 N and m = 4 kg, rearranged a = F / m, and got 36 / 4 = 9.' },
      { at: 148, text: 'Watch the unit on the intermediate line: m/s is velocity, whereas acceleration is change in velocity per second, so m/s².' },
      { at: 224, text: 'Remember that 1 Newton equals 1 kg·m/s², so dividing Newtons by kilograms always leaves m/s².' },
      { at: 278, text: 'Try the five quick questions on SI units next to lock this in completely.' },
    ],
  },
  nextStepsSummary: 'Build on your progress and address the units concept.',
  next: [
    { key: 'practice', title: 'Start remedial practice', sub: '5 questions on Units', action: 'Start remedial practice', icon: f('next-practice') },
    { key: 'chat', title: 'Open chat', sub: 'Ask Grace Namusoke a follow-up question', action: 'Open chat', icon: f('next-chat') },
    { key: 'tutor', title: 'Book live class', sub: 'Join a live Physics revision session', action: 'Book live class', icon: f('next-tutor') },
  ],
  practice: [
    { text: 'What is the correct SI unit for acceleration?', options: ['m/s', 'm/s²', 'N·m', 'kg·m/s'], answer: 1 },
    { text: 'A net force of 24 N acts on a 6 kg trolley. What is its acceleration?', options: ['4 m/s', '4 m/s²', '144 m/s²', '0.25 m/s²'], answer: 1 },
    { text: 'Which unit is equivalent to 1 Newton (1 N)?', options: ['1 kg·m/s', '1 kg·m/s²', '1 kg/m²', '1 m/s²'], answer: 1 },
    { text: 'If a 3 kg object accelerates at 5 m/s², what net force acts on it?', options: ['15 N', '15 m/s²', '8 N', '1.67 N'], answer: 0 },
    { text: 'Why is m/s incorrect for acceleration?', options: ['It measures mass', 'It measures force', 'It measures speed/velocity, not rate of change of velocity', 'It is not an SI unit'], answer: 2 },
  ],
};
