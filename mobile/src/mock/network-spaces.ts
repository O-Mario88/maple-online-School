/**
 * Sample data for School Network's teacher space (reference 5's teacher panel with reference 6's
 * teacher page) and school dashboard (reference 5's institution panel), word for word. The pages'
 * fixed copy is lib/network/frames.ts. Illustrative.
 */
import type { FeedHome } from '@/lib/network/feed';
import { feedHome, SPACE_FRAMES } from '@/lib/network/frames';

import { img, PROFILE, riverside } from './network-assets';
import { photos } from './photos';

/** References 5 and 6: the teacher's own space. */
export const teacherSpace: FeedHome = feedHome(SPACE_FRAMES.teacher, {
  // The design teacher, Sarah N., as every other teacher page shows the signed-in teacher.
  person: { name: 'Sarah N.', role: 'Teacher', avatar: photos.teacherHome.sarah },
  strip: {
    title: 'My Classes',
    link: 'View All',
    items: [
      // Sarah's first three classes, as her classes list orders them.
      { title: 'O-Level English', sub: '32 learners', icon: 'people' },
      { title: 'O-Level Mathematics', sub: '30 learners', icon: 'people' },
      { title: 'O-Level Mathematics', sub: '31 learners', icon: 'people' },
    ],
  },
  posts: [
    {
      // Sarah's plants question, as the learner's space (mock network-home) and its review show it.
      id: 'sarah-s3-plants',
      author: { name: 'Sarah N.', badge: 'Teacher', context: 'Kampala Hill School', avatar: photos.teacherHome.sarah },
      ago: '1h ago',
      title: 'Why do plants need sunlight to grow?',
      body: 'Write a short explanation in 3–5 sentences.',
      media: { kind: 'responses', count: 32, action: 'View & Give Feedback', image: img.plant },
      reactions: 36,
      comments: 24,
      shares: 0,
      topics: ['from-learners'],
    },
    {
      id: 'otieno-fractions',
      author: { name: 'Mr. Otieno K.', badge: 'Teacher', context: 'Hillview Primary School', avatar: img.otieno },
      ago: '5h ago',
      title: 'Teaching Idea: Making Fractions Fun 🍊',
      body: 'I used everyday objects (orange, paper strips and a pitcher) to help learners understand fractions. Here’s the activity guide.',
      media: { kind: 'resource', resource: { name: 'Fractions Activity Guide (PDF)', size: '1.2 MB', kind: 'Classroom Activity' } },
      reactions: 128,
      comments: 18,
      shares: 42,
      topics: ['ideas', 'resources'],
    },
  ],
  right: [
    {
      kind: 'insights',
      title: 'Welcome, Sarah 👋',
      sub: 'Engage your learners, share ideas with fellow teachers, and access classroom resources.',
      stats: [
        { value: '48', label: 'My Learners', icon: 'people' },
        { value: '12', label: 'Active Questions', icon: 'help' },
        { value: '5', label: 'Projects', icon: 'calendar' },
        { value: '92%', label: 'Participation', icon: 'chart' },
      ],
    },
    {
      kind: 'jobs',
      title: 'Teaching Opportunities',
      jobs: [
        { title: 'Math Teacher (Secondary)', school: 'Riverside Secondary School' },
        { title: 'Science Teacher (A Level)', school: 'Bright Futures Academy' },
      ],
    },
    {
      kind: 'events',
      title: 'Upcoming PD & Events',
      events: [{ month: 'NOV', day: '18', title: 'Using Projects to Build Problem-Solving Skills', by: 'Online Webinar · 4:00 PM EAT' }],
    },
  ],
});

/** Reference 5: the school's own dashboard, signed in as its admin. */
export const schoolSpace: FeedHome = feedHome(SPACE_FRAMES.school, {
  person: { name: 'Riverside Secondary School', role: 'School Admin', avatar: img.crest },
  account: { name: 'Riverside Secondary School', avatar: img.crest, role: 'School Account' },
  school: { name: 'Riverside Secondary School', href: PROFILE, crest: img.crest },
  posts: [
    {
      id: 'riverside-innovation-club',
      author: { ...riverside, context: 'Secondary School' },
      ago: '2h ago',
      body: 'Our Science Innovation Club showcased amazing projects at the Regional STEM Fair! Proud of our learners’ creativity and problem-solving.',
      media: { kind: 'grid', images: [img.robotics, img.fair, img.trophy] },
      reactions: 1200,
      comments: 86,
      shares: 204,
      topics: ['my-school', 'events'],
    },
    {
      id: 'riverside-maths-vacancy',
      author: { ...riverside, context: 'Secondary School' },
      ago: '1d ago',
      body: '',
      media: { kind: 'vacancy', title: 'Mathematics Teacher (Secondary)', meta: 'Full-time · Kampala · Apply by: 30 Nov', action: 'Apply Now' },
      reactions: 318,
      comments: 24,
      shares: 67,
      topics: ['opportunities'],
    },
  ],
  right: [
    {
      kind: 'insights',
      title: 'Your School at a Glance',
      sub: 'Last 30 days',
      stats: [
        { value: '18,420', label: 'Profile views', icon: 'eye', change: '+28%' },
        { value: '3,560', label: 'Engagements', icon: 'person', change: '+34%' },
        { value: '412', label: 'Applications', icon: 'clipboard', change: '+41%' },
      ],
    },
    { kind: 'promo', eyebrow: 'Now Open', title: 'Admission Season', body: 'Accepting applications for S1 – S6 (Day & Boarding)', action: 'Apply to Riverside', icon: 'cap' },
    {
      kind: 'pathway',
      title: 'Our Education Pathway',
      steps: [
        { label: 'Primary Schools', sub: '(Feeder Partners)', icon: 'cap' },
        { label: 'Riverside Secondary', sub: '(S1 – S6)', icon: 'building', crest: img.crest },
        { label: 'Higher Institutions', sub: '(University & Colleges)', icon: 'library' },
      ],
    },
    { kind: 'checks', title: 'Partnership Highlights', items: ['12 Primary Feeder Schools', '3 University Partners', 'STEM Innovation Network', 'Teacher Exchange Program'] },
  ],
});
