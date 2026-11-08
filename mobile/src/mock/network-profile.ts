/**
 * Sample data for Riverside Secondary School's School Network profile (reference 6's institution page),
 * word for word, with each tab's content. Illustrative.
 */
import type { SchoolProfile } from '@/lib/network/profile';

import { gallery, img, nav, PROFILE, riverside } from './network-assets';

export const riversideProfile: SchoolProfile = {
  slug: 'riverside',
  name: 'Riverside Secondary School',
  verified: true,
  kind: 'Secondary School',
  place: 'Kampala, Uganda',
  banner: img.campus,
  crest: img.crest,
  about: {
    title: 'About Our School',
    body: 'A leading secondary school nurturing confident, creative and globally prepared learners.',
    chips: [
      { label: 'O’Level & A’Level', icon: 'building' },
      { label: 'Boarding & Day', icon: 'building' },
      { label: 'STEM, Arts & Sports', icon: 'people' },
    ],
    photo: img.robotics,
  },
  highlights: [
    { value: '1,200', label: 'Learners', icon: 'people' },
    { value: '98%', label: 'Pass Rate', icon: 'trophy' },
    { value: '25', label: 'Teachers', icon: 'cap' },
    { value: '12', label: 'Years', icon: 'library' },
  ],
  updates: [{ title: 'Our Robotics Team Wins National STEM Challenge! 🏆', ago: '2h ago', image: img.trophy }],
  posts: [
    {
      id: 'riverside-profile-robotics',
      author: riverside,
      ago: '2h ago',
      body: 'Our Robotics Team Wins National STEM Challenge! 🏆 Thank you to our teachers, parents and partners.',
      media: { kind: 'grid', images: gallery },
      reactions: 1200,
      comments: 86,
      shares: 204,
      topics: [],
    },
  ],
  programs: [
    { title: 'O’Level (S1 – S4)', detail: 'The Uganda Lower Secondary Curriculum, with competency-based projects in every subject.' },
    { title: 'A’Level (S5 – S6)', detail: 'Sciences, Arts and Mathematics combinations, with university and career guidance.' },
    { title: 'STEM, Arts & Sports', detail: 'Robotics, science and innovation clubs, music and drama, and inter-school sports.' },
  ],
  admissions: {
    status: 'Now Open',
    detail: 'Accepting applications for S1 – S6 (Day & Boarding).',
    steps: ['Apply on Maple with your latest report card', 'Sit the entry assessment', 'Meet the admissions team with your parent or guardian'],
  },
  jobs: [{ title: 'Mathematics Teacher (Secondary)', meta: 'Full-time · Kampala · Apply by: 30 Nov' }],
  events: [{ month: 'NOV', day: '12', title: 'Open Day – Riverside Secondary', detail: 'Tour the campus and meet our teachers.' }],
  gallery,
  nav: [
    {
      items: nav([
        ['home', 'School Home', 'home', '/network/school'],
        ['posts', 'Posts & Updates', 'edit', '/network'],
        ['admissions', 'Admissions', 'cap', '/admin/admissions'],
        ['jobs', 'Teaching Vacancies', 'briefcase', '/network/school'],
        ['events', 'Events', 'calendar', '/network/school'],
        ['partnerships', 'Partnerships', 'people', '/network/school'],
        ['analytics', 'Analytics', 'chart', '/network/school'],
        ['manage', 'Manage Profile', 'people', PROFILE],
        ['settings', 'Settings', 'settings', '/admin/settings'],
      ]),
    },
  ],
};
