/**
 * The public homepage's content in real builds (D17: one page, the design's look, only what is true).
 * The design's sample data (mock/public.ts) adds what isn't true yet: platform figures, a film, a
 * lesson video, IB and Common Core, and teachers' photos (S6 in the phase 1 plan). Live classes come
 * from the API (./live-classes.ts).
 */
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';

import type { Landing } from './types';

const IMAGES = {
  hero: require('@/assets/images/home/hero.png') as number,
  sticky: require('@/assets/images/home/sticky.png') as number,
  trophy: require('@/assets/images/home/trophy.png') as number,
  uneb: require('@/assets/images/home/badge-uneb.png') as number,
  kcse: require('@/assets/images/home/badge-kcse.png') as number,
  waec: require('@/assets/images/home/badge-waec.png') as number,
  igcse: require('@/assets/images/home/badge-igcse.png') as number,
};

export const HOME_CONTENT: Landing = {
  eyebrow: 'Learning without borders',
  // The learner, globe and teachers from the design's photo, without its printed cards (528×440,
  // shown at the hero's 515 px height).
  heroPhoto: IMAGES.hero,
  heroFrame: { w: 618, h: 515, left: 740, phoneX: 0, phoneW: 618 },
  headline: { lead: 'A global online school', pre: 'for a ', accent: 'brighter future.' },
  sub: 'Live classes, self-paced subjects and the curriculums your school follows, anytime and anywhere.',
  curricula: [
    { code: 'UNEB', region: 'Uganda', badge: IMAGES.uneb },
    { code: 'KCSE', region: 'Kenya', badge: IMAGES.kcse },
    { code: 'WAEC', region: 'West Africa', badge: IMAGES.waec },
    { code: 'IGCSE', region: 'Cambridge', badge: IMAGES.igcse },
  ],
  trust: [
    { label: 'Live & recorded classes', icon: 'check', color: Maple.successText },
    { label: 'Verified teachers', icon: 'person', color: Maple.blue },
    { label: 'Learn at your own pace', icon: 'check', color: Maple.navy },
  ],
  stats: [],
  stickyNote: IMAGES.sticky,
  liveClasses: [],
  sampleLesson: {
    title: 'The Pythagorean theorem',
    questions: [
      { text: 'In a right triangle, if a = 3 and b = 4, what is the value of c?', options: ['5', '6', '7', '12'], answer: 0 },
      { text: 'A ladder 13 m long reaches 12 m up a wall. How far is its foot from the wall?', options: ['1 m', '5 m', '25 m', '7 m'], answer: 1 },
      { text: 'Which set of sides makes a right triangle?', options: ['2, 3, 4', '5, 12, 13', '4, 5, 6', '6, 7, 8'], answer: 1 },
    ],
    trophy: IMAGES.trophy,
    results: ['See your score straight away', 'Keep going with a free account'],
    copy: {
      heading: 'Try 3 questions\nbefore you sign up.',
      intro: 'Three quick questions on the Pythagorean theorem. Pick an answer for each and see your score straight away.',
      points: [
        { label: 'Three quick questions', icon: 'check', color: Palette.sky700 },
        { label: 'Instant score', icon: 'check', color: Palette.sky700 },
        { label: 'No account needed', icon: 'check', color: Maple.successText },
      ],
      perfect: 'All three right. Create a free account to keep going.',
      partial: 'Good start. Create a free account to keep practising.',
      finish: 'Create a free account',
    },
  },
};
