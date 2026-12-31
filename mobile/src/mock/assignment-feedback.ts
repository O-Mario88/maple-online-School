/**
 * Sample data for a learner's marked assignment ("Forces in motion"), from Edwin's reference of 21 Dec 2026, in the
 * shape the Go API answers with (openapi MarkedWork). The voice note and video are Maple's own samples, read by a
 * computer voice. api/cmd/seed-design stores it all; each score is out of an even share of the marks.
 */
import { photos } from './photos';

const f = (n: string): number => photos.feedback[n];

export const assignmentFeedback = {
  ref: 'm7',
  title: 'Forces in motion',
  subject: 'Physics',
  /** The weekdays it was handed in and marked. */
  submitted: 'Mon',
  marked: 'Wed',
  score: 18,
  max_score: 20,
  percent: 90,
  framework: 'CBC',
  // The words of the school's own O-Level scale (school-academics.ts): 80 to 90 is Exceeding, one step under the top.
  level: 'Exceeding',
  verdict: 'Well done',
  summary: 'A strong and well-structured response. Your reasoning is clear and your calculations are mostly correct.',
  comment:
    'Well done! Your application of F = ma is mostly correct and your working is clear. The only improvement needed is the units of acceleration: use m/s² (metres per second squared) instead of m/s. Always include the correct SI units in your final answer.',
  rubric: 'RACE',
  criteria: [
    { key: 'relevance', label: 'Relevance', score: 5, max: 5, note: 'Fully addresses the question and applies the concept of force and acceleration appropriately.' },
    { key: 'accuracy', label: 'Accuracy', score: 3, max: 5, note: 'Main method is correct, but there is a units error in the acceleration value.' },
    { key: 'coherence', label: 'Coherence', score: 5, max: 5, note: 'Logical, step-by-step presentation that is easy to follow.' },
    { key: 'excellence', label: 'Excellence', score: 5, max: 5, note: 'Shows strong understanding and good application of Newton’s second law (F = ma).' },
  ],
  skills: [
    { label: 'Newton’s laws', icon: 'flask' },
    { label: 'Force calculations', icon: 'calculator' },
    { label: 'Units & SI', icon: 'setSquare' },
    { label: 'Problem solving', icon: 'settings' },
  ],
  teacher: { name: 'Grace Namusoke', role: 'Physics Teacher · Maple Online School', country_code: 'UG', verified: true, photo: f('teacher') },
  voice: { recording: require('@/assets/audio/forces-voice-note.m4a') as number, seconds: 42 },
  video: {
    recording: require('@/assets/video/forces-walkthrough.mp4') as number,
    seconds: 318,
    title: 'Video walkthrough',
    text: 'A step-by-step explanation of the solution, including the correct units and common mistakes to avoid.',
    frame: f('video'),
    chapters: [
      { at: 0, title: 'Overview of Newton’s second law (F = ma)' },
      { at: 72, title: 'Calculating acceleration from 36 N and 4 kg' },
      { at: 156, title: 'Why acceleration uses m/s² instead of m/s' },
      { at: 235, title: 'Checking SI units in your final answer' },
    ],
    transcript: [
      { at: 1, text: 'Hello, and well done on Forces in motion. In this video we go through question one together.' },
      { at: 10, text: 'A force of 36 N acts on a cart of mass 4 kg. We want to find its acceleration.' },
      { at: 21, text: 'Before any calculation, think about what is happening. The cart is being pushed, so it speeds up.' },
      { at: 31, text: 'Newton’s second law tells us how quickly. Force equals mass times acceleration: F = ma.' },
      { at: 42, text: 'A bigger force gives a bigger acceleration. A bigger mass gives a smaller one.' },
      { at: 50, text: 'You feel this whenever you push an empty wheelbarrow, then push the same wheelbarrow full of sand.' },
      { at: 60, text: 'Each letter has its own unit. Force is in newtons, mass is in kilograms, and acceleration is in m/s².' },
      { at: 73, text: 'Now the calculation. Start by listing what you are given, as you did very well in your own work.' },
      { at: 84, text: 'F = 36 N. m = 4 kg. The acceleration, a, is what we want.' },
      { at: 97, text: 'Check that the units are ready to use. The force is already in newtons and the mass is already in kilograms, so nothing needs converting.' },
      { at: 111, text: 'Next, make a the subject. F = ma. Divide both sides by m, and we get a = F / m.' },
      { at: 124, text: 'Now put the numbers in. a = 36 / 4.' },
      { at: 133, text: '36 divided by 4 is 9. So the number in your answer, 9, is right.' },
      { at: 144, text: 'Notice how each step sits on its own line. That is why your work earned full marks for coherence.' },
      { at: 157, text: 'Here is the one thing to put right. You wrote 9 m/s.' },
      { at: 168, text: 'Metres per second is the unit of speed. It says how far something moves in each second.' },
      { at: 180, text: 'Acceleration is different. It says how much the speed changes in each second.' },
      { at: 191, text: 'So we take a change in speed, in m/s, and divide it by a time, in seconds.' },
      { at: 204, text: 'Metres per second, per second. We write that as m/s².' },
      { at: 216, text: 'For our cart, 9 m/s² means that after one second it moves at 9 m/s, after two seconds at 18 m/s, and after three seconds at 27 m/s.' },
      { at: 236, text: 'Let us finish with a check you can use in every physics answer.' },
      { at: 245, text: 'First, ask what the question wants. Here it wants an acceleration, so the unit must be m/s².' },
      { at: 260, text: 'Second, test your answer. 4 kg × 9 m/s² = 36 N, which is the force we started with. So the answer is right.' },
      { at: 277, text: 'Third, write a full sentence. The acceleration is 9 m/s².' },
      { at: 289, text: 'Two mistakes are common. One is leaving the unit out. The other is using minutes when the unit needs seconds, so change minutes to seconds before you divide.' },
      { at: 306, text: 'Now try the five practice questions on units. Well done again, and see you in class.' },
    ],
  },
  pages: [
    { image: f('page-1'), note: 'Q1 · Acceleration of the cart' },
    { image: f('page-2'), note: 'Q2 · Forces on the cart and the net force' },
    { image: f('page-3'), note: 'Q3 · Newton’s second law and the units' },
  ],
  next_steps: 'Build on your progress and address the units concept.',
  practice: {
    topic: 'Units',
    questions: [
      {
        text: 'What is the correct SI unit for acceleration?',
        options: ['m/s', 'm/s²', 'N·m', 'kg·m/s'],
        answer: 1,
        explanation: 'Acceleration is how much the speed (m/s) changes each second, so its unit is metres per second squared (m/s²).',
        group: 'Acceleration units',
      },
      {
        text: 'A cart gains 6 m/s of speed in 2 seconds. What is its average acceleration?',
        options: ['3 m/s', '12 m/s²', '3 m/s²', '6 m/s²'],
        answer: 2,
        explanation: 'Divide the change in speed by the time: 6 ÷ 2 = 3 m/s².',
        group: 'Acceleration units',
      },
      {
        text: 'A net force of 24 N acts on a 6 kg trolley. What is its acceleration?',
        options: ['4 m/s²', '4 m/s', '144 m/s²', '0.25 m/s²'],
        answer: 0,
        explanation: 'Use a = F ÷ m: 24 N ÷ 6 kg = 4 m/s².',
        group: 'Acceleration units',
      },
      {
        text: 'A cyclist speeds up by 12 m/s over 1 minute. What is the acceleration?',
        options: ['12 m/s²', '2 m/s²', '0.2 m/s', '0.2 m/s²'],
        answer: 3,
        explanation: 'Change minutes to seconds first: 1 minute is 60 s, so 12 ÷ 60 = 0.2 m/s².',
        group: 'Converting time units',
      },
      {
        text: 'A bus accelerates from rest to 18 m/s in half a minute. What is its acceleration?',
        options: ['36 m/s²', '0.6 m/s²', '0.6 m/s', '9 m/s²'],
        answer: 1,
        explanation: 'Half a minute is 30 s, so 18 ÷ 30 = 0.6 m/s².',
        group: 'Converting time units',
      },
    ],
  },
};
