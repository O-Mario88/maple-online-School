/**
 * Sample data for the learner's Learning Progress page: Daniel's subjects, each with a skill tree
 * (root, branch topics with key skills) and feedback with what to do next, plus learning time, goals and achievements.
 * Tree colours are worked out by lib/progress.ts from each node's mastery percentage or outcome level.
 */
import type { Feedback } from '@/lib/progress';

import { photos } from './photos';
import { biology, chemistry, mathematics, physics } from './progress-trees';
import { Maple } from '@/constants/maple';

const p = (n: string): number => photos.progress[n];

/**
 * The feedback the tree leads down to, as progress/skill-tree-data.ts writes it: the learner's one list of next steps, on
 * the outcomes his teacher marked as needing work, furthest from Demonstrating first.
 */
const mathsFeedback: Feedback = {
  summary: `You've shown 3 of ${mathematics.total} key skills in Mathematics in marked work. Trigonometry 1 is going well. Focus next on Data Collection and Display.`,
  recommendations: [
    {
      id: 'outcome-s3-math-03-h',
      text: 'Try: How tall is it?',
      detail: 'Data Collection and Display · about 40 min',
      state: 'struggling',
      pick: { id: 's3-math-03-h', topic: 's3-math-03' },
    },
    {
      id: 'outcome-s3-math-04-d',
      text: 'Revisit Vectors',
      detail: 'Vectors · about 20 min',
      state: 'struggling',
      pick: { id: 's3-math-04-d', topic: 's3-math-04' },
    },
  ],
};

/** Feedback on a subject with no marked work yet. */
const fresh = (subject: string, first: string, total: number): Feedback => ({
  summary: `You've shown 0 of ${total} key skills in ${subject} in marked work. Start with ${first}: your first marked work will show here.`,
  recommendations: [],
});

/** A science with no marked work yet, on its tab. */
const science = (name: string, sample: typeof biology) => ({
  name, short: name, done: 0, total: sample.total, color: Maple.blue, icon: p('subj-science'), tree: sample.tree,
  feedback: fresh(name, sample.tree.root.name, sample.total),
});

export const progressMap = {
  learner: 'Daniel',
  termMastered: 3,
  monthGain: 0,
  curricula: ['O-Level Curriculum', 'UNEB UCE Syllabus', 'Cambridge IGCSE'],
  subjects: [
    { name: 'Mathematics', short: 'Mathematics', done: 3, total: mathematics.total, color: Maple.blue, icon: p('subj-maths'), tree: mathematics.tree, feedback: mathsFeedback },
    science('Biology', biology),
    science('Chemistry', chemistry),
    science('Physics', physics),
  ],
  /** Hours per day: video lessons, practice questions, assignments, live classes, reading. */
  activity: {
    categories: [
      { label: 'Video Lessons', color: Maple.blue },
      { label: 'Practice Questions', color: Maple.blue },
      { label: 'Assignments', color: Maple.successText },
      { label: 'Live Classes', color: '#F97316' },
      { label: 'Reading', color: Maple.warning },
    ],
    days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    week: [
      [0.8, 0.4, 0.4, 0.4, 0.1],
      [1.1, 0.6, 0.4, 0.5, 0.1],
      [0.9, 0.3, 0.1, 0.5, 0.2],
      [0.7, 0.8, 0, 0.1, 0],
      [0.5, 0.4, 0.3, 0.2, 0.1],
      [0.4, 0.3, 0, 0, 0],
      [0.9, 0.5, 0, 0.8, 0.1],
    ],
    month: [
      [0.7, 0.5, 0.3, 0.4, 0.2],
      [0.9, 0.5, 0.4, 0.4, 0.1],
      [0.8, 0.4, 0.2, 0.4, 0.2],
      [0.6, 0.6, 0.2, 0.2, 0.1],
      [0.6, 0.4, 0.3, 0.3, 0.1],
      [0.5, 0.3, 0.1, 0, 0.3],
      [0.8, 0.4, 0.1, 0.6, 0.2],
    ],
  },
  goals: [
    { title: 'Master Trigonometry 1', done: 2, total: 4, unit: 'skills', icon: p('subj-maths'), subject: 0, node: 's3-math-02' },
    { title: 'Improve Data Collection and Display', done: 1, total: 8, unit: 'skills', icon: p('subj-maths'), subject: 0, node: 's3-math-03' },
    { title: 'Read 2 Books This Month', done: 1, total: 2, unit: 'books', icon: p('subj-english'), subject: -1, node: '' },
  ],
  achievements: [
    { title: 'Fractions Mastery', sub: 'Completed 5 skills', when: '2 days ago', icon: p('badge-1') },
    { title: 'Consistent Learner', sub: '7 days in a row', when: '1 week ago', icon: p('badge-2') },
    { title: 'Top 10%', sub: 'In Mathematics', when: '2 weeks ago', icon: p('badge-3') },
    { title: 'Reading Champion', sub: 'Completed 10 books', when: '2 weeks ago', icon: p('badge-4') },
  ],
  history: [
    { when: 'Today, 4:10 PM', subject: 'Mathematics', title: 'Percentage Calculations', score: '7 / 10', minutes: 18 },
    { when: 'Yesterday, 6:45 PM', subject: 'Mathematics', title: 'Fraction Word Problems', score: '8 / 10', minutes: 22 },
    { when: 'Thu, 29 Oct', subject: 'English', title: 'Finding the Main Idea', score: '6 / 8', minutes: 15 },
    { when: 'Wed, 28 Oct', subject: 'Science', title: 'Digestion Quiz', score: '5 / 10', minutes: 12 },
    { when: 'Mon, 26 Oct', subject: 'Exam Skills', title: 'Command Words', score: '9 / 15', minutes: 25 },
  ],
  trophy: p('trophy'),
  milestoneIcon: p('milestone'),
};
export type ProgressMap = typeof progressMap;
