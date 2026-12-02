/**
 * The For Schools page's sample (Dec 2026 reference), without the reference's invented results,
 * customer logos and returns. The design database stores the same words as the site's schools content
 * (api cmd/seed-design/schools.go), and the schemes' topics and objectives as its sample curriculum;
 * real builds take the plans from the plans on sale and the schemes from the curriculum.
 */
import type { SchoolsPage } from '@/features/public/schools/schools';

import { plans as payPlans } from './access';
import { photos } from './photos';

export const schoolsPage: SchoolsPage = {
  eyebrow: 'For schools & institutions',
  title: 'Better Learning.\nHigher Results.\nHappier Teachers.',
  highlight: 'Results.',
  sub: 'MAPLE helps schools deliver world-class academic support with live classes, structured curricula, past papers and real-time progress tracking.',
  promises: ['UNEB, KCSE, WAEC, IGCSE and more', 'Supports in-class and after-school learning', 'Set up in 15 minutes, no technical skills needed'],
  photo: photos.schoolsHeroPhone,
  note: null,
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
  },
  plans: payPlans.school.map((p) => ({ id: p.id, name: p.name, monthly: p.monthly, currency: 'UGX', blurb: p.blurb })),
  preview: { title: 'Curriculum Template Preview', sub: 'Get a glimpse of the schemes of work Maple builds from your curriculum.' },
  schemes: [
    {
      track: 'NCDC',
      country: 'Uganda',
      level: 'Primary',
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
      className: 'S1',
      subject: 'Mathematics',
      topics: [
        { position: 1, title: 'Number Bases', objectives: ['Convert numbers between base ten and other bases'] },
        { position: 2, title: 'Working with Integers', objectives: ['Add, subtract, multiply and divide positive and negative numbers'] },
        { position: 3, title: 'Fractions, Decimals and Percentages', objectives: ['Convert between fractions, decimals and percentages'] },
        { position: 4, title: 'Algebraic Expressions', objectives: ['Simplify and evaluate algebraic expressions'] },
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
};
