/**
 * Sample data for the learner's Learning Progress page: Daniel's subjects, each with a skill tree
 * (root, branch topics with key skills) and feedback with what to do next, plus learning time, goals and achievements.
 * Tree colours are worked out by lib/progress.ts from each node's mastery percentage or outcome level.
 */
import type { CbcLevel, Feedback, Leaf, SkillTree } from '@/lib/progress';

import { photos } from './photos';
import { Maple } from '@/constants/maple';

const p = (n: string): number => photos.progress[n];
/** A learning outcome with the CBC level its teacher recorded, or none yet. */
const o = (id: string, name: string, level?: CbcLevel): Leaf => ({ id, name, percent: null, ...(level ? { level } : {}) });

/**
 * Daniel's S3 classes as the real app draws them (plan/skill-tree-data.ts): a subject's first topic is the root, the
 * next four its branches, none locked; a sixth topic (Quadratic Expressions) has no place on the tree but counts. A branch's key skills are its learning outcomes
 * (Maple's own wording), each at the level its teacher recorded; seed-design stores them as marked Activities of
 * Integration. Topic percentages are his mastery from marked work; a topic with none shows a dash. Counts are the
 * outcomes at Demonstrating, or the topic's one mastery skill where it has no outcomes.
 */
const maths: SkillTree = {
  root: { id: 'quadratic-equations', name: 'Quadratic Equations', done: 0, total: 1, percent: 20 },
  topics: [
    {
      id: 'geometry',
      name: 'Geometry & Mensuration',
      done: 1,
      total: 4,
      percent: null,
      prereq: [],
      leaves: [
        o('geo-areas', 'Find the areas of plane shapes', 'demonstrating'),
        o('geo-solids', 'Find surface areas and volumes of solids', 'developing'),
        o('geo-circles', 'Use circle properties to find angles', 'further_practice'),
        o('geo-problems', 'Solve mensuration problems from daily life'),
      ],
    },
    {
      id: 'trigonometry',
      name: 'Trigonometry',
      done: 0,
      total: 2,
      percent: null,
      prereq: [],
      leaves: [o('trig-ratios', 'Use sine, cosine and tangent in right-angled triangles', 'developing'), o('trig-elevation', 'Solve problems on angles of elevation')],
    },
    { id: 'fractions', name: 'Fractions & Decimals', done: 0, total: 1, percent: null, prereq: [], leaves: [] },
    {
      id: 'linear-algebra',
      name: 'Linear Algebra',
      done: 2,
      total: 4,
      percent: null,
      prereq: [],
      leaves: [
        o('lin-simultaneous', 'Solve simultaneous linear equations', 'demonstrating'),
        o('lin-graphs', 'Draw and read straight-line graphs', 'demonstrating'),
        o('lin-inequalities', 'Solve linear inequalities', 'developing'),
        o('lin-word', 'Form equations from word problems'),
      ],
    },
  ],
};

/**
 * The feedback the tree leads down to, as plan/skill-tree-data.ts writes it: the mastery engine's recommendation
 * first, then the outcomes his teacher marked as needing work, furthest from Demonstrating first.
 */
const mathsFeedback: Feedback = {
  summary: "You've shown 3 of 13 key skills in Mathematics in marked work. Linear Algebra is going well. Focus next on Quadratic Equations.",
  recommendations: [
    {
      id: 'topic-quadratic-equations',
      text: 'Complete a fresh independent exercise set for Quadratic Equations with 100% accuracy',
      detail: 'Quadratic Equations · about 25 min',
      state: 'struggling',
      pick: { id: 'quadratic-equations' },
    },
    {
      id: 'outcome-geo-circles',
      text: 'Practise: Use circle properties to find angles',
      detail: 'Geometry & Mensuration · Further practice',
      state: 'struggling',
      pick: { id: 'geo-circles', topic: 'geometry' },
    },
    {
      id: 'outcome-geo-solids',
      text: 'Practise: Find surface areas and volumes of solids',
      detail: 'Geometry & Mensuration · Developing',
      state: 'developing',
      pick: { id: 'geo-solids', topic: 'geometry' },
    },
  ],
};

/** A subject with two topics: a root and one branch with no outcomes yet. */
const pair = (first: string, last: string): SkillTree => ({
  root: { id: 'first', name: first, done: 0, total: 1, percent: null },
  topics: [{ id: 'last', name: last, done: 0, total: 1, percent: null, prereq: [], leaves: [] }],
});
/** Feedback on a subject with no marked work yet. */
const fresh = (subject: string, first: string): Feedback => ({
  summary: `You've shown 0 of 2 key skills in ${subject} in marked work. Start with ${first}: your first marked work will show here.`,
  recommendations: [],
});

const biology = pair('Respiration', 'Cell Structure');
const chemistry = pair('Acids, Bases & Salts', 'Stoichiometry & Moles');
const physics = pair('Linear & Non-Linear Motion', 'Work, Energy & Power');

export const progressMap = {
  learner: 'Daniel',
  termMastered: 3,
  monthGain: 0,
  curricula: ['O-Level Curriculum', 'UNEB UCE Syllabus', 'Cambridge IGCSE'],
  subjects: [
    { name: 'Mathematics', short: 'Mathematics', done: 3, total: 13, color: Maple.blue, icon: p('subj-maths'), tree: maths, feedback: mathsFeedback },
    { name: 'Biology', short: 'Biology', done: 0, total: 2, color: Maple.blue, icon: p('subj-science'), tree: biology, feedback: fresh('Biology', 'Respiration') },
    { name: 'Chemistry', short: 'Chemistry', done: 0, total: 2, color: Maple.blue, icon: p('subj-science'), tree: chemistry, feedback: fresh('Chemistry', 'Acids, Bases & Salts') },
    { name: 'Physics', short: 'Physics', done: 0, total: 2, color: Maple.blue, icon: p('subj-science'), tree: physics, feedback: fresh('Physics', 'Linear & Non-Linear Motion') },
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
    { title: 'Master Linear Algebra', done: 2, total: 4, unit: 'skills', icon: p('subj-maths'), subject: 0, node: 'linear-algebra' },
    { title: 'Improve Geometry & Mensuration', done: 1, total: 4, unit: 'skills', icon: p('subj-maths'), subject: 0, node: 'geometry' },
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
