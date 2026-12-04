/**
 * The For Teachers page's sample (Dec 2026 reference). The design database stores it as the site's
 * teachers content (api cmd/seed-design/teachers.go). The reference's earnings card and its "Watch How
 * It Works" video are left out: Maple keeps no record of a teacher's earnings to show the public and has
 * no such video. The teacher's words are the design's sample; a real build shows a teacher's words only
 * when Maple stores them.
 */
import type { TeachersPage } from '@/features/public/for-teachers/teachers';

import { photos } from './photos';

export const teachersPage: TeachersPage = {
  eyebrow: 'For Teachers',
  headline: { lead: 'Teach live, sell subjects', pre: 'and ', accent: 'get paid on Maple' },
  sub: 'Turn your teaching expertise into real impact and income. Create your storefront, teach live classes, sell recorded lessons, and reach learners across Africa and beyond.',
  photo: photos.teachers.hero,
  highlights: ['Reach global learners', 'Flexible teaching', 'Multiple earning options', 'Trusted & secure platform'],
  cta: { label: 'Apply to Teach', href: '/teachers/apply' },
  second: null,
  features: [
    { icon: 'building', title: 'Your Storefront', body: 'Showcase your expertise' },
    { icon: 'live', title: 'Live Classes', body: 'Teach in real time' },
    { icon: 'play', title: 'Sell Courses', body: 'Recorded lessons & series' },
    { icon: 'wallet', title: 'Weekly Payouts', body: 'Get paid reliably' },
    { icon: 'people', title: 'Grow Your Brand', body: 'Build a global learner base' },
  ],
  why: {
    title: 'Why teach on Maple?',
    items: [
      { icon: 'target', title: 'Bigger Reach', body: 'Teach learners from Uganda, Africa and around the world.' },
      { icon: 'diamond', title: 'Multiple Income Streams', body: 'Earn from live classes, recorded lessons, tutoring and bootcamps.' },
      { icon: 'calendar', title: 'Flexible & Convenient', body: 'Teach anytime, anywhere — from a phone, tablet or computer.' },
      { icon: 'shield', title: 'Verified & Trusted', body: 'Build credibility with a verified teacher badge and reviews.' },
    ],
  },
  steps: {
    title: 'How to get started',
    items: [
      { icon: 'userPlus', title: 'Apply', body: 'Tell us about your expertise and upload your teaching certificate.' },
      { icon: 'shield', title: 'Get Verified', body: 'We review your documents within two working days and activate your teacher badge.' },
      { icon: 'screen', title: 'Publish & Teach', body: 'Set your prices, publish your first subject and start teaching live or recorded.' },
    ],
  },
  testimonial: {
    quote: 'Maple has given me a global classroom. I teach my subjects, reach more learners, and earn a consistent income.',
    name: 'Mr. Patrick M.',
    role: 'Mathematics Teacher',
    photo: photos.teachers.patrick,
    verified: true,
  },
  join: {
    title: 'Join a global community of teachers',
    body: 'Educators, mentors and subject experts growing learners together on Maple.',
    cta: { label: 'Apply to Teach Today', href: '/teachers/apply' },
  },
};
