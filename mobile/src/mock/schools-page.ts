/**
 * The For Schools page's sample (Dec 2026 reference), without the reference's customer logos and returns.
 * The design database stores the same words as the site's schools content (api cmd/seed-design/schools_page.go),
 * the schemes' topics and objectives as its sample curriculum, and the results cohort's records
 * (mock/school-results.ts); real builds take the plans from the plans on sale, the schemes from the
 * curriculum, the results from open schools' records and the trusted strip from the curriculum and the
 * School Network. The strip's items below are what the API lists from the design database.
 */
import type { SchoolsPage } from '@/features/public/schools/schools';

import { plans as payPlans } from './access';
import { photos } from './photos';
import { schoolResults } from './school-results';

export const schoolsPage: SchoolsPage = {
  eyebrow: 'For schools & institutions',
  title: 'Better Learning.\nHigher Results.\nHappier Teachers.',
  highlight: 'Results.',
  sub: 'MAPLE helps schools deliver world-class academic support with live classes, structured curricula, past papers and real-time progress tracking.',
  promises: ['UNEB, KCSE, WAEC, IGCSE and more', 'Supports in-class and after-school learning', 'Set up in 15 minutes, no technical skills needed'],
  photo: photos.schoolsHero,
  photoLabel: 'A teacher and three learners smiling at a laptop',
  note: photos.schoolsNote,
  features: [
    { icon: 'live', tint: 'blue', title: 'Live Classes', detail: 'Expert teachers for every subject' },
    { icon: 'book', tint: 'red', title: 'Past Papers', detail: 'Interactive practice with solutions' },
    { icon: 'layers', tint: 'blue', title: 'Curriculum Support', detail: 'Ready-to-use schemes and lesson plans' },
    { icon: 'chart', tint: 'green', title: 'Progress Tracking', detail: 'Real-time analytics for students and classes' },
    { icon: 'people', tint: 'orange', title: 'Teacher Development', detail: 'Training and resources for your staff' },
    { icon: 'grid', tint: 'blue', title: 'Flexible Integration', detail: 'Works alongside your school systems' },
  ],
  calculator: {
    title: 'Cost Calculator',
    sub: 'See what Maple costs for your school',
    studentsLabel: 'Number of students',
    students: 300,
    button: 'Calculate cost',
    note: 'Prices are per learner for a month, from the school plans on sale.',
    resultsTitle: 'Cost a month',
    noStudents: 'Enter how many students your school has.',
    perLearner: 'per learner',
  },
  plans: payPlans.school.map((p) => ({ id: p.id, name: p.name, monthly: p.monthly, currency: 'UGX', blurb: p.blurb })),
  preview: {
    title: 'Curriculum Template Preview',
    sub: 'Get a glimpse of the schemes of work Maple builds from your curriculum.',
    schemeLabel: 'Scheme of work (sample)',
    number: 'No.',
    topic: 'Topic',
    objectives: 'Learning Objectives',
  },
  schemes: [
    {
      track: 'NCDC',
      country: 'Uganda',
      level: 'Primary',
      classes: 'P1–P7',
      className: 'P7',
      subject: 'Mathematics',
      topics: [
        { position: 1, title: 'Understanding Fractions', objectives: ['Name and show fractions as parts of a whole and of a group'] },
        {
          position: 2,
          title: 'Equivalent Fractions',
          objectives: [
            'Understand that equivalent fractions name the same amount of a whole',
            'Be able to find, compare and simplify equivalent fractions',
            'Appreciate fair sharing when dividing things into equal parts',
          ],
        },
        { position: 3, title: 'Adding and Subtracting Fractions', objectives: ['Add and subtract fractions with different denominators'] },
        { position: 4, title: 'Decimals and Place Value', objectives: ['Read, write and order decimals to three places'] },
        { position: 5, title: 'Operations with Decimals', objectives: ['Add, subtract, multiply and divide decimals'] },
        { position: 6, title: 'Real-Life Problem Solving', objectives: ['Solve everyday problems with fractions and decimals'] },
      ],
    },
    {
      track: 'NCDC',
      country: 'Uganda',
      level: 'Lower Secondary',
      classes: 'S1–S4',
      className: 'S1',
      subject: 'Mathematics',
      topics: [
        // Senior One Mathematics' first four topics and each one's first learning outcome, as the syllabus the
        // curriculum is imported from has them (api internal/curriculum/syllabus, ug-lower-secondary s1/mathematics).
        { position: 1, title: 'Number Bases', objectives: ['Identify numbers in any base using an abacus.'] },
        {
          position: 2,
          title: 'Working with Integers',
          objectives: ['Identify, read and write natural numbers as numerals and words in million, billion and trillion.'],
        },
        { position: 3, title: 'Fractions, Percentages and Decimals', objectives: ['Describe different types of fractions.'] },
        { position: 4, title: 'Rectangular Cartesian Coordinates in 2 Dimensions', objectives: ['Draw and label the Cartesian plane.'] },
      ],
    },
  ],
  setup: {
    title: 'Start 15-Minute School Setup',
    sub: 'Get your school up and running in just 15 minutes. No technical skills required.',
    steps: [
      { title: 'Create school account', detail: 'Basic school details' },
      { title: 'Choose curriculum', detail: 'Select subjects and classes' },
      { title: 'Add students (or import)', detail: 'Quick upload or manual entry' },
      { title: 'Start learning', detail: 'Access classes, past papers and more' },
    ],
    cta: 'Start 15-Minute Setup',
  },
  demo: null,
  results: schoolResults,
  meta: {
    title: 'Maple for Schools: Live Classes, Curricula and Progress Tracking',
    description: 'Give your school live classes, schemes of work built from your curriculum, past papers and progress tracking. See what it costs and set up in 15 minutes.',
  },
  trusted: {
    title: 'Trusted by Schools',
    sub: 'The curricula Maple teaches and the verified schools on the Maple School Network.',
    viewAll: { label: 'View all', href: '/network' },
    items: [
      { kind: 'curriculum', name: 'NCDC', detail: 'Uganda' },
      { kind: 'school', name: 'Maple Online Academy', detail: 'Online' },
      { kind: 'school', name: 'Kigezi Hills College', detail: 'Kabale' },
      { kind: 'school', name: 'Lakeview International School', detail: 'Kampala' },
      { kind: 'school', name: 'St. Mary’s Girls’ School', detail: 'Mbarara' },
      { kind: 'school', name: 'Riverside High School', detail: 'Entebbe' },
      { kind: 'school', name: 'Greenhill Academy', detail: 'Jinja' },
    ],
  },
};
