/** Learner fixtures (design builds only; never bundled in deployment). */

import { assignmentFeedback } from './assignment-feedback';
import { photos } from './photos';
import { Maple } from '@/constants/maple';

export type LessonKind = 'video' | 'notes' | 'quiz' | 'live';

export interface MockCourse {
  id: string;
  title: string;
  subject: string;
  level: string;
  board: string;
  teacher: string;
  rating: number;
  learners: number;
  priceUGX: number;
  progress: number;
  summary: string;
  outcomes: string[];
  modules: { title: string; downloaded: boolean; lessons: { id: string; title: string; minutes: number; kind: LessonKind; done: boolean }[] }[];
}

export interface MockQuestion {
  n: number;
  text: string;
  options: string[];
  answer: number;
  marks: number;
  walkthrough: string;
  steps?: { label: string; math: string }[];
}

export const courses: MockCourse[] = [
  {
    id: 'c-math-s3',
    title: 'S3 Mathematics: Algebra and Functions',
    subject: 'Mathematics',
    level: 'S3',
    board: 'UNEB UCE',
    teacher: 'Mr. Daniel Ssempala',
    rating: 4.8,
    learners: 1240,
    priceUGX: 45000,
    progress: 0.42,
    summary: 'Quadratics, simultaneous equations and functions, taught through Kampala market and boda-boda problems.',
    outcomes: ['Factorise and solve quadratic equations', 'Solve simultaneous equations three ways', 'Sketch and read linear and quadratic graphs'],
    modules: [
      {
        title: 'Expressions and factorisation',
        downloaded: true,
        lessons: [
          { id: 'l1', title: 'Expanding brackets', minutes: 12, kind: 'video', done: true },
          { id: 'l2', title: 'Common factors and grouping', minutes: 14, kind: 'video', done: true },
          { id: 'l3', title: 'Check your understanding', minutes: 8, kind: 'quiz', done: true },
        ],
      },
      {
        title: 'Quadratic equations',
        downloaded: true,
        lessons: [
          { id: 'l4', title: 'Solving by factorising', minutes: 16, kind: 'video', done: true },
          { id: 'l5', title: 'Completing the square', minutes: 18, kind: 'video', done: false },
          { id: 'l6', title: 'The quadratic formula', minutes: 15, kind: 'notes', done: false },
          { id: 'l7', title: 'Live revision with Mr. Ssempala', minutes: 45, kind: 'live', done: false },
        ],
      },
      {
        title: 'Simultaneous equations',
        downloaded: false,
        lessons: [
          { id: 'l8', title: 'Elimination', minutes: 14, kind: 'video', done: false },
          { id: 'l9', title: 'Substitution', minutes: 13, kind: 'video', done: false },
          { id: 'l10', title: 'Word problems from the market', minutes: 20, kind: 'quiz', done: false },
        ],
      },
    ],
  },
  {
    id: 'c-bio-s4',
    title: 'S4 Biology: Genetics and Evolution',
    subject: 'Biology',
    level: 'S4',
    board: 'UNEB UCE',
    teacher: 'Ms. Grace Atim',
    rating: 4.9,
    learners: 980,
    priceUGX: 0,
    progress: 0.15,
    summary: 'Inheritance, variation and natural selection with field examples from Queen Elizabeth National Park.',
    outcomes: ['Explain monohybrid crosses', 'Interpret pedigree charts', 'Describe natural selection'],
    modules: [
      { title: 'Cells and chromosomes', downloaded: false, lessons: [{ id: 'b1', title: 'DNA and genes', minutes: 15, kind: 'video', done: true }, { id: 'b2', title: 'Mitosis and meiosis', minutes: 18, kind: 'video', done: false }] },
      { title: 'Inheritance', downloaded: false, lessons: [{ id: 'b3', title: 'Monohybrid crosses', minutes: 20, kind: 'video', done: false }, { id: 'b4', title: 'Sex linkage', minutes: 14, kind: 'notes', done: false }] },
    ],
  },
  {
    id: 'c-chem-s5',
    title: 'S5 Chemistry: Physical Chemistry Bootcamp',
    subject: 'Chemistry',
    level: 'S5',
    board: 'UNEB UACE',
    teacher: 'Dr. Ruth Namusoke',
    rating: 4.7,
    learners: 410,
    priceUGX: 80000,
    progress: 0,
    summary: 'Moles, energetics and kinetics for A-Level, with past-paper drills every week.',
    outcomes: ['Master mole calculations', 'Use Hess’s law', 'Read rate graphs'],
    modules: [{ title: 'The mole', downloaded: false, lessons: [{ id: 'k1', title: 'Moles and mass', minutes: 16, kind: 'video', done: false }] }],
  },
  {
    id: 'c-eng-p7',
    title: 'P7 English: PLE Composition and Comprehension',
    subject: 'English',
    level: 'P7',
    board: 'UNEB PLE',
    teacher: 'Mrs. Harriet Akello',
    rating: 4.8,
    learners: 2310,
    priceUGX: 30000,
    progress: 0.6,
    summary: 'Letters, compositions and comprehension the way PLE examiners mark them.',
    outcomes: ['Write a formal letter', 'Answer comprehension in full sentences', 'Plan a composition in five minutes'],
    modules: [{ title: 'Letters', downloaded: true, lessons: [{ id: 'e1', title: 'Formal letters', minutes: 12, kind: 'video', done: true }] }],
  },
];

export const nextUp = {
  courseId: 'c-math-s3',
  lessonId: 'l5',
  title: 'Completing the square',
  subject: 'Mathematics',
  minutes: 18,
  reason: 'Next in Quadratic equations · you got 2 of 3 right on the last quiz',
};

export const streak = { days: 12, minutesToday: 34, goalMinutes: 40 };

export const pastPapers = [
  {
    id: 'pp-uce-math-2025',
    board: 'UNEB',
    exam: 'UCE',
    subject: 'Mathematics',
    year: 2025,
    paper: 'Paper 1',
    minutes: 20,
    marks: 4,
    attempts: 3412,
    uploader: 'Mr. Daniel Ssempala',
    views: 18_420,
    rating: 4.8,
    likes: 2_310,
    comments: 186,
    questions: [
      { n: 1, text: 'Factorise completely: 6x² − 13x + 6', options: ['(2x − 3)(3x − 2)', '(6x − 1)(x − 6)', '(3x + 2)(2x + 3)', '(2x + 3)(3x − 2)'], answer: 0, marks: 3, walkthrough: '2 min · Mr. Ssempala', steps: [{ label: 'Find two numbers that multiply to 36 and add to −13', math: '−9 and −4' }, { label: 'Split the middle term', math: '6x² − 9x − 4x + 6' }, { label: 'Factorise in pairs', math: '3x(2x − 3) − 2(2x − 3) = (2x − 3)(3x − 2)' }] },
      { n: 2, text: 'Solve 2x + 3y = 12 and x − y = 1', options: ['x = 3, y = 2', 'x = 2, y = 3', 'x = 4, y = 3', 'x = 3, y = 1'], answer: 0, marks: 4, walkthrough: '2 min · Mr. Ssempala', steps: [{ label: 'Make x the subject of the second equation', math: 'x = y + 1' }, { label: 'Put it into the first equation', math: '2(y + 1) + 3y = 12' }, { label: 'Solve for y', math: '5y = 10, so y = 2' }, { label: 'Find x', math: 'x = 2 + 1 = 3' }] },
      { n: 3, text: 'A boda-boda fare rises from UGX 2,000 to UGX 2,500. Find the percentage increase.', options: ['20%', '25%', '50%', '12.5%'], answer: 1, marks: 2, walkthrough: '1 min · Mr. Ssempala', steps: [{ label: 'Find the increase', math: '2,500 − 2,000 = 500' }, { label: 'Divide by the old fare', math: '500 ÷ 2,000 × 100% = 25%' }] },
      { n: 4, text: 'Find the gradient of the line through (1, 2) and (4, 11)', options: ['2', '3', '9', '1/3'], answer: 1, marks: 2, walkthrough: '1 min · Mr. Ssempala', steps: [{ label: 'Change in y over change in x', math: '(11 − 2) ÷ (4 − 1)' }, { label: 'Work it out', math: '9 ÷ 3 = 3' }] },
    ] as MockQuestion[],
  },
  { id: 'pp-uce-bio-2025', board: 'UNEB', exam: 'UCE', subject: 'Biology', year: 2025, paper: 'Paper 1', minutes: 150, marks: 100, attempts: 2210, uploader: 'Ms. Grace Atim', views: 9_860, rating: 4.7, likes: 1_140, comments: 92, questions: [] as MockQuestion[] },
  { id: 'pp-ple-sci-2025', board: 'UNEB', exam: 'PLE', subject: 'Integrated Science', year: 2025, paper: 'Paper 1', minutes: 135, marks: 100, attempts: 5120, uploader: 'Ms. Nambasa', views: 24_300, rating: 4.9, likes: 3_480, comments: 241, questions: [] as MockQuestion[] },
  { id: 'pp-uace-chem-2024', board: 'UNEB', exam: 'UACE', subject: 'Chemistry', year: 2024, paper: 'Paper 2', minutes: 180, marks: 100, attempts: 860, uploader: 'Dr. Ruth Namusoke', views: 3_720, rating: 4.6, likes: 412, comments: 37, questions: [] as MockQuestion[] },
  // The paper of his last finished practice (pastPaperRecord below), the Exam page's sample paper.
  { id: 'pp-uce-math-2023', board: 'UNEB', exam: 'UCE', subject: 'Mathematics', year: 2023, paper: 'Paper 1', minutes: 89, marks: 40, attempts: 1940, uploader: 'Mr. Daniel Ssempala', views: 7_420, rating: 4.7, likes: 860, comments: 64, questions: [] as MockQuestion[] },
];

/** The sample papers the learner saved, as the past papers design counts them (3). */
export const savedPastPapers = ['pp-uce-math-2025', 'pp-uce-bio-2025', 'pp-ple-sci-2025'];

/** The sample learner's own record on Past Papers, with the design's figures. */
export const pastPaperRecord = {
  saved: 3,
  sessions: 8,
  attempts: [
    { id: 2, paper_id: 1, mode: 'practice' as const, title: 'UCE Mathematics 2023 – P1', answered: 100, correct: 76, total: 100, percent: 76, completed: true, at: '2026-03-24T10:24:00', score: 76, out_of: 100, written: 0, to_mark: false, withdrawn: false, withdrawn_at: null },
    { id: 1, paper_id: 2, mode: 'practice' as const, title: 'UCE Physics 2022 – P1', answered: 42, correct: 42, total: 100, percent: 42, completed: false, at: '2026-03-23T16:15:00', score: 42, out_of: 100, written: 0, to_mark: false, withdrawn: true, withdrawn_at: '2026-03-25T09:00:00' },
  ],
  progress: { papers: 5, percent: 68 },
};

export const shorts = [
  { id: 's1', title: 'S3 · Completing the square in 60 seconds', teacher: 'Mr. Daniel Ssempala', subject: 'Mathematics', seconds: 58, likes: 1820, board: 'x² + 6x + 9 = (x + 3)²' },
  { id: 's2', title: 'S2 · Photosynthesis & chlorophyll explained', teacher: 'Ms. Grace Atim', subject: 'Biology', seconds: 47, likes: 960, board: '6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂' },
  { id: 's3', title: 'P7 · PLE composition opening techniques', teacher: 'Mrs. Harriet Akello', subject: 'English', seconds: 55, likes: 2410, board: '“The day I nearly missed the bus…”' },
  { id: 's4', title: 'S3 · Acids, bases & the mole concept', teacher: 'Dr. Ruth Namusoke', subject: 'Chemistry', seconds: 60, likes: 740, board: 'n = m ÷ M' },
  { id: 's5', title: 'S3 · Reading a distance–time graph', teacher: 'Mr. Isaac Mugisha', subject: 'Physics', seconds: 74, likes: 510, board: 'speed = gradient' },
];

export const live = [
  { id: 'lv1', title: 'S3 Maths: Simultaneous equations', teacher: 'Mr. Daniel Ssempala', when: 'Today · 16:00', kind: 'school' as const, seats: '28 of 40', status: 'soon' as const },
  { id: 'lv2', title: 'UCE Biology revision bootcamp', teacher: 'Ms. Grace Atim', when: 'Sat · 10:00', kind: 'bootcamp' as const, seats: '112 of 150', status: 'booked' as const },
  { id: 'lv3', title: 'Homework rescue: Physics', teacher: 'Mr. Isaac Mugisha', when: 'Available now · 15 min', kind: 'rescue' as const, seats: '1 to 1', status: 'open' as const },
  { id: 'lv4', title: 'Homework rescue: Chemistry', teacher: 'Dr. Ruth Namusoke', when: 'Available now · 15 min', kind: 'rescue' as const, seats: '1 to 1', status: 'open' as const },
];

export const classroom = {
  title: 'S3 Maths: Simultaneous equations',
  teacher: 'Mr. Daniel Ssempala',
  participants: 28,
  poll: { question: 'Which method is quicker here?', options: ['Elimination', 'Substitution'], votes: [19, 7] },
  chat: [
    { name: 'Amina N.', text: 'Can we use elimination for question 2?' },
    { name: 'Brian O.', text: 'I got x = 3, y = 2' },
    { name: 'Mr. Ssempala', text: 'Correct, Brian. Amina, yes: multiply the second equation by 3 first.' },
  ],
};

export type AssignmentState = 'due' | 'draft' | 'submitted' | 'graded';

/**
 * Daniel's assignments in his S3 classes, from Edwin's Assignments reference (21 Dec 2026). The two pieces of marked
 * work and his ten topic checks (topicChecks) are the learner home's twelve pieces of marked work.
 */
export const assignments = [
  { id: 'a5', kind: 'assignment', title: 'Designing a school garden', subject: 'S3 · Mathematics · Quadratic equations', due: 'Today · 23:59', state: 'draft' as AssignmentState, max: 20 },
  { id: 'a1', kind: 'assignment', title: 'Cell division', subject: 'S3 · Biology · Mitosis and the cell cycle', due: 'Tomorrow · 08:00', state: 'due' as AssignmentState, max: 20 },
  { id: 'a2', kind: 'assignment', title: 'Persuasive writing', subject: 'S3 · English · Argument and persuasion', due: 'Fri · 16:00', state: 'due' as AssignmentState, max: 25 },
  { id: 'a3', kind: 'assignment', title: 'Mapping rainfall', subject: 'S3 · Geography · Weather and climate', due: 'Submitted Mon', state: 'submitted' as AssignmentState, max: 20 },
  {
    id: 'm7',
    kind: 'assignment',
    title: 'Forces in motion',
    subject: 'S3 · Physics · Force, mass and acceleration',
    due: 'Marked last week',
    state: 'graded' as AssignmentState,
    max: 20,
    score: 18,
    /** Set and marked by a Maple teacher, whose words and marks are the marked page's (assignment-feedback.ts). */
    teacher: assignmentFeedback.teacher.name,
    feedback: assignmentFeedback.comment,
  },
  {
    id: 'a4',
    kind: 'assignment',
    title: 'Acid–base reactions',
    subject: 'S3 · Chemistry · Acids, bases and neutralisation',
    due: 'Marked last week',
    state: 'graded' as AssignmentState,
    max: 20,
    score: 16,
    feedback: 'Your equations are balanced and your method is clear. Name the salt formed in every reaction.',
  },
];

/** Daniel's marked topic checks, handed in one on each day of his streak, newest first; the Assignments page keeps them behind its Filter. */
export const topicChecks = [
  { id: 'c1', kind: 'quiz', title: 'S3 Linear Motion — Topic Check', subject: 'S3 · Physics', due: 'Marked today', state: 'graded' as AssignmentState, max: 100, score: 82 },
  { id: 'c2', kind: 'quiz', title: 'S3 Respiration — Topic Check', subject: 'S3 · Biology', due: 'Marked yesterday', state: 'graded' as AssignmentState, max: 100, score: 90 },
  { id: 'c3', kind: 'quiz', title: 'S3 Acids, Bases and Salts — Topic Check', subject: 'S3 · Chemistry', due: 'Marked Mon', state: 'graded' as AssignmentState, max: 100, score: 88 },
  { id: 'c4', kind: 'quiz', title: 'S3 Formal Writing — Topic Check', subject: 'S3 · English', due: 'Marked Sun', state: 'graded' as AssignmentState, max: 100, score: 84 },
  { id: 'c5', kind: 'quiz', title: 'S3 Population and Settlement — Topic Check', subject: 'S3 · Geography', due: 'Marked Sat', state: 'graded' as AssignmentState, max: 100, score: 87 },
  { id: 'c6', kind: 'quiz', title: 'S3 Quadratic Equations — Topic Check', subject: 'S3 · Mathematics', due: 'Marked Fri', state: 'graded' as AssignmentState, max: 100, score: 92 },
  { id: 'c7', kind: 'quiz', title: 'S3 Gaseous Exchange — Topic Check', subject: 'S3 · Biology', due: 'Marked Thu', state: 'graded' as AssignmentState, max: 100, score: 90 },
  { id: 'c8', kind: 'quiz', title: 'S3 Rates of Reaction — Topic Check', subject: 'S3 · Chemistry', due: 'Marked last week', state: 'graded' as AssignmentState, max: 100, score: 88 },
  { id: 'c9', kind: 'quiz', title: 'S3 Comprehension — Topic Check', subject: 'S3 · English', due: 'Marked last week', state: 'graded' as AssignmentState, max: 100, score: 84 },
  { id: 'c10', kind: 'quiz', title: 'S3 Map Reading — Topic Check', subject: 'S3 · Geography', due: 'Marked 4 Dec', state: 'graded' as AssignmentState, max: 100, score: 87 },
];

/** The activities and exercises in Daniel's subjects, on the topic each class is on now. */
export const subjectPractice = [
  { key: 'mathematics', name: 'Mathematics', level: 'S3', topics: 13, topic: 'Quadratic Equations', activities: 42, exercises: 18 },
  { key: 'biology', name: 'Biology', level: 'S3', topics: 9, topic: 'Growth in Plants and Animals', activities: 36, exercises: 20 },
  { key: 'english', name: 'English', level: 'S3', topics: 12, topic: 'Argument and persuasion', activities: 28, exercises: 14 },
  { key: 'geography', name: 'Geography', level: 'S3', topics: 11, topic: 'Weather and climate', activities: 30, exercises: 16 },
];

export type MasteryState = 'mastered' | 'review' | 'locked';

export const mastery = [
  { subject: 'Mathematics', skills: [{ name: 'Expanding', state: 'mastered' as MasteryState }, { name: 'Factorising', state: 'mastered' as MasteryState }, { name: 'Quadratics', state: 'review' as MasteryState }, { name: 'Simultaneous eqns', state: 'locked' as MasteryState }, { name: 'Functions', state: 'locked' as MasteryState }] },
  { subject: 'Biology', skills: [{ name: 'Cells', state: 'mastered' as MasteryState }, { name: 'DNA', state: 'review' as MasteryState }, { name: 'Inheritance', state: 'locked' as MasteryState }] },
  { subject: 'English', skills: [{ name: 'Letters', state: 'mastered' as MasteryState }, { name: 'Comprehension', state: 'mastered' as MasteryState }, { name: 'Composition', state: 'review' as MasteryState }] },
];

/**
 * Daniel's passport, the learner every learner page shows. Term 3 2026 is his published Kampala Hill report card
 * (the school's sample); each record names his class level there and the school's own term names.
 */
export const passport = {
  learner: 'Daniel Okello',
  id: 'MLP-UG-2026-004812',
  records: [
    { term: 'Term 3 2026', school: 'Kampala Hill School', class: 'S3', average: 86, verified: true },
    { term: 'Term 2 2026', school: 'Kampala Hill School', class: 'S3', average: 78, verified: true },
    { term: 'Term 1 2026', school: 'Kampala Hill School', class: 'S3', average: 74, verified: true },
    { term: 'Term 3 2025', school: 'Kampala Hill School', class: 'S2', average: 71, verified: true },
  ],
  selfStudy: [
    { title: 'S4 Biology: Genetics and Evolution', hours: 6, completed: false },
    { title: 'P7 English: PLE Composition', hours: 9, completed: true },
  ],
  certificates: [
    { title: 'Algebra Foundations', issuer: 'Maple Online School', date: 'Aug 2026', credential: 'CERT-7F3K-21' },
    { title: 'National Science Fair: Silver', issuer: 'Uganda National Science Week', date: 'Jul 2026', credential: 'CERT-9QW2-08' },
  ],
};

const dash = (n: string): number => photos.dashboard[n];

/** The learner home dashboard ("Your Next 20 Minutes"), built to its reference. */
export const dashboard = {
  name: 'Daniel',
  hero: dash('hero'),
  avatar: dash('avatar'),
  resume: { title: 'Fractions and Decimals', meta: 'Mathematics • Primary 7', progress: 0.6, course: 'fractions-and-decimals' },
  stats: [
    { icon: dash('fire'), value: '12', label: 'Day Streak', note: 'Keep going!', sub: 'You’re on fire! 🔥', phoneNote: 'Keep going!' },
    { icon: dash('target'), value: '3/5', label: 'Tasks Today', note: '2 remaining', sub: 'You can do it!', phoneNote: '' },
    { icon: dash('trophy'), value: '75%', label: 'Weekly Goal', note: 'Great progress', sub: 'You’re ahead! 🎉', phoneNote: '' },
  ],
  subjects: [
    { name: 'Mathematics', short: 'Maths', detail: 'Continue learning', icon: dash('subj-maths') },
    { name: 'English', short: 'English', detail: 'Read & practice', icon: dash('subj-english') },
    { name: 'Science', short: 'Science', detail: 'Explore & discover', icon: dash('subj-science') },
    { name: 'Social Studies', short: 'Social', detail: 'Learn about the world', icon: dash('subj-social') },
  ],
  plan: [
    { at: '10:00 AM', title: 'Live Class', detail: 'Mathematics with Ms. Achieng', tag: 'Live in 5 min', live: true, icon: dash('plan-1') },
    { at: '11:30 AM', title: 'Fractions Practice', detail: 'Complete 10 questions', tag: '20 min', live: false, icon: dash('plan-2') },
    { at: '2:00 PM', title: 'Read Chapter 3', detail: 'English', tag: '15 min', live: false, icon: dash('plan-3') },
    { at: '4:00 PM', title: 'Science Video', detail: 'Watch and take notes', tag: '20 min', live: false, icon: dash('plan-4') },
    { at: '6:00 PM', title: 'Daily Reflection', detail: 'How did you do today?', tag: '5 min', live: false, icon: dash('plan-5') },
  ],
  live: { subject: 'Mathematics', when: 'Today • 10:00 AM – 10:40 AM', phoneWhen: 'Today • 10:00 AM', teacher: 'Ms. Achieng', photo: dash('teacher'), art: dash('laptop'), slug: 'p7-maths-revision-bootcamp' },
  urgent: [
    { title: 'Fractions Quiz', due: 'Due today • 11:59 PM', action: 'Start', primary: true, icon: dash('assign-1') },
    { title: 'English Essay', due: 'Due tomorrow', action: 'View', primary: false, icon: dash('assign-2') },
  ],
  continue: [
    { title: 'Fractions and Decimals', meta: 'Mathematics • Primary 7', progress: 0.6, color: Maple.successText, photo: dash('thumb-1') },
    { title: 'Reading Comprehension', meta: 'English • Primary 7', progress: 0.3, color: Maple.successText, photo: dash('thumb-2') },
    { title: 'Living Things', meta: 'Science • Primary 7', progress: 0.25, color: Maple.blue, photo: dash('thumb-3') },
  ],
  activity: [
    { title: 'Completed: Ecosystems Video', at: '2 hours ago', icon: dash('activity-1') },
    { title: 'Scored 90% in English Practice', at: '1 day ago', icon: dash('activity-2') },
    { title: 'Joined Science Live Class', at: '1 day ago', icon: dash('activity-3') },
  ],
};

const co = (n: string): number => photos.courseOverview[n];

/** Course overview and 3-tap module map (Fractions and Decimals), built to its reference. */
export const courseOverview = {
  id: 'fractions-and-decimals',
  subject: 'Mathematics',
  level: 'Primary 7',
  subjectIcon: co('subject'),
  title: 'Fractions and Decimals',
  sub: 'Build a strong understanding of fractions and decimals and learn how to use them in real life.',
  progress: 0.6,
  byTime: true,
  hero: co('hero'),
  heroPhone: co('hero-phone'),
  stats: [
    { icon: co('stat-lessons'), value: '12', label: 'Lessons' },
    { icon: co('stat-time'), value: '3h 20m', label: 'Total time' },
    { icon: co('stat-trophy'), value: '75%', label: 'Class average' },
    { icon: co('stat-ends'), value: 'Ends in', label: '6 weeks' },
  ],
  modules: [
    { n: 1, title: 'Understanding Fractions', progress: 1, icon: co('module-1') },
    { n: 2, title: 'Equivalent Fractions', progress: 0.6, icon: co('module-2') },
    { n: 3, title: 'Adding and Subtracting Fractions', progress: 0, icon: co('module-3') },
    { n: 4, title: 'Decimals and Place Value', progress: 0, icon: co('module-4') },
    { n: 5, title: 'Operations with Decimals', progress: 0, icon: co('module-5') },
    { n: 6, title: 'Real-Life Problem Solving', progress: 0, icon: co('module-6') },
  ],
  current: {
    title: 'Module 2: Equivalent Fractions',
    sub: 'Learn how to identify, create, and compare equivalent fractions. This helps you simplify fractions and solve real-life problems.',
    size: '120 MB • 4 lessons',
    // NCDC learning outcomes, written with the syllabus verbs (know/understand, able to, appreciate).
    outcomes: [
      'Understand that equivalent fractions name the same amount of a whole',
      'Be able to find, compare and simplify equivalent fractions',
      'Appreciate fair sharing when dividing things into equal parts',
    ],
    skills: ['computation', 'critical'] as const,
    lessons: [
      { title: '1. What are Equivalent Fractions?', kind: 'Video lesson', length: '12 min', status: 'done' as const, thumb: co('lesson-1'), domain: 'knowledge' as const },
      { title: '2. Finding Equivalent Fractions', kind: 'Video lesson', length: '15 min', status: 'current' as const, thumb: co('lesson-2'), domain: 'skills' as const },
      { title: '3. Simplifying Fractions', kind: 'Video lesson', length: '14 min', status: 'todo' as const, thumb: co('lesson-3'), domain: 'skills' as const },
      { title: '4. Practice and Real-Life Examples', kind: 'Practice', length: '10 questions', status: 'todo' as const, thumb: co('lesson-4'), domain: 'values' as const },
    ],
  },
  resources: [
    { title: 'Module Notes', meta: 'PDF • 2 MB', icon: co('file-1') },
    { title: 'Workbook', meta: 'PDF • 4 MB', icon: co('file-2') },
    { title: 'Practice Questions', meta: 'PDF • 1 MB', icon: co('file-3') },
    { title: 'Key Points', meta: 'PDF • 1 MB', icon: co('file-4') },
  ],
  progressBreakdown: { completed: 4, inProgress: 2, notStarted: 6 },
  // The squad is the class's other eleven learners: the six pictured and five more.
  squad: { learners: 12, faces: co('squad'), more: 5 },
  badges: [
    { title: 'Lesson Streak', detail: '3 days', icon: co('badge-1') },
    { title: 'Quick Learner', detail: 'Completed 2 lessons', icon: co('badge-2') },
    { title: 'Top Performer', detail: 'Top 20%', icon: co('badge-3') },
  ],
};

export { examSimulator } from './exam';
export { liveHub } from './live-hub';
export { networkHome } from './network-home';
export { communityFeed, learnerFeed } from './network-feeds';
export { schoolFeed, teacherFeed } from './network-feeds-staff';
export { schoolSpace, teacherSpace } from './network-spaces';
export { riversideProfile } from './network-profile';
export { assignmentThinking } from './assignment-thinking';
export { assignmentWork } from './assignment-work';
export { activityPage } from './learner-activity';
export { assignmentFeedback };
export { learnerHome } from './learner-home';
export { learnerDashboard } from './learner-dashboard';
export { projectsPage } from './projects';
export { libraryHub } from './library-hub';
export { learnerPlan } from './learner-plan';
export { videoHub } from './learner-video';
export { schoolNetwork } from './school-network';
export { examRegistration } from './exam-registration';
export { schoolProspectus } from './school-prospectus';
export { careerCompass } from './career-compass';
export { progressMap } from './progress-map';
export { squadRoom } from './squad-room';
export { billingHub } from './billing-hub';
export { learnerAccount } from './learner-account';
export * as explore from './learner-explore';
export { questionReview } from './network-review';
