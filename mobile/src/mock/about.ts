/**
 * The About page's sample (Dec 2026 reference). The design database stores it as the site's about
 * content (api cmd/seed-design/about.go); a real build counts each figure from the database instead of
 * drawing the sample's. The reference's learner satisfaction figure is left out: Maple keeps no record
 * of it. Its links to a global reach page and a partners page are left out too: neither page is built.
 */
import type { AboutPage } from '@/features/public/about/about';

import { photos } from './photos';

export const aboutPage: AboutPage = {
  eyebrow: 'About Maple Online School',
  headline: { lead: 'Quality education.', pre: 'Real progress. ', accent: 'A brighter future.' },
  sub: 'Maple Global Online School brings great teachers and exam-ready lessons to every learner, wherever they live and whatever their connection.',
  photo: photos.about.hero,
  cta: { label: 'Start Free Trial', href: '/sign-up' },
  second: { label: 'Contact Sales', href: '/help' },
  stats: [
    { metric: 'learners', value: '1,000,000+', label: 'Learners', icon: 'cap' },
    { metric: 'schools', value: '500+', label: 'Schools', icon: 'school' },
    { metric: 'resources', value: '10,000+', label: 'Books and resources', icon: 'layers' },
    { metric: 'countries', value: '150+', label: 'Countries', icon: 'globe' },
    { metric: 'teachers', value: '10,000+', label: 'Certified teachers', icon: 'people' },
  ],
  mission: { title: 'Our Mission', body: 'To deliver accessible, high-quality, and exam-ready learning that empowers every learner to achieve their full potential.' },
  vision: { title: 'Our Vision', body: 'A world where every learner, in every community, can access the education, support, and opportunities to succeed.' },
  values: {
    title: 'Our Values',
    items: [
      { label: 'Learner First', icon: 'people' },
      { label: 'Safety & Trust', icon: 'shield' },
      { label: 'Excellence', icon: 'chart' },
      { label: 'Inclusion', icon: 'hand' },
      { label: 'Sustainability', icon: 'leaf' },
    ],
  },
  impact: {
    eyebrow: 'Our Impact & Reach',
    title: 'Expanding access to quality education',
    body: 'Trusted by learners, parents, and schools across multiple countries, Maple Online School continues to grow its impact in Africa and beyond.',
    map: photos.about.globe,
    link: null,
  },
  why: {
    eyebrow: 'Why Maple Online School',
    cards: [
      { icon: 'screen', title: 'Flexible & Accessible', body: 'Learn anytime, anywhere, even on low data.' },
      { icon: 'layers', title: 'Curriculum Aligned', body: 'Content tailored to national and regional curriculums.' },
      { icon: 'people', title: 'Teacher & School Support', body: 'Tools and resources for effective teaching and school management.' },
      { icon: 'chart', title: 'Measurable Progress', body: 'Track learning, practice, and exam readiness with clear insights.' },
    ],
  },
  partners: {
    title: 'Trusted by leading education partners',
    items: [
      { name: 'UNEB', detail: 'Uganda National Examinations Board', logo: photos.about.uneb, wordmark: false },
      { name: 'NCDC', detail: 'National Curriculum Development Centre', logo: photos.about.ncdc, wordmark: false },
      { name: 'Cambridge', detail: 'International Education', logo: photos.about.cambridge, wordmark: true },
      { name: 'Google for Education', detail: '', logo: photos.about.google, wordmark: true },
    ],
    link: null,
  },
  join: {
    title: 'Join a growing learning community',
    body: 'Be part of a trusted, innovative, and inclusive online school that’s shaping brighter futures across Africa and beyond.',
    cta: { label: 'Get Started Today', href: '/sign-up' },
  },
};
