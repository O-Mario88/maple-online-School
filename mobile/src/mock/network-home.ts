/**
 * Sample data for the learner's School Network home (the Nov 2026 "Learn · Ask · Answer · Explore
 * Together" design): Daniel in Primary 5 at Riverside Primary, his level's teacher questions, a P5
 * project and a classmate's notes. Everything is for Primary 5 only. Illustrative.
 */
import type { LearnerNetworkHome } from '@/lib/network/learner-home';

import { photos } from './photos';

type Photo = number;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The next time it is this hour in Kampala (today, or tomorrow once it has passed), whenever the sample is opened. */
function nextAt(hour: number): string {
  const at = (d: Date) => `${new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kampala' }).format(d)}T${String(hour).padStart(2, '0')}:00:00+03:00`;
  const now = new Date();
  const today = at(now);
  return new Date(today) > now ? today : at(new Date(now.getTime() + DAY_MS));
}

const achieng = { name: 'Ms. Achieng S.', badge: 'Teacher', context: 'Riverside Primary School', avatar: photos.liveHub['tutor-1'] };

export const networkHome: LearnerNetworkHome = {
  learner: { name: 'Daniel Okello', short: 'Daniel O.', level: 'Primary 5', avatar: require('@/assets/images/mock/pp-daniel.png') as Photo },
  school: 'Riverside Primary School',
  hero: require('@/assets/images/network-learner-hero.jpg') as Photo,
  openQuestions: 6,
  questionsForMe: 3,
  className: 'My Class – Primary 5',
  classmates: {
    faces: [
      require('@/assets/images/mock/class-face-1.jpg') as Photo,
      require('@/assets/images/mock/class-face-2.jpg') as Photo,
      require('@/assets/images/mock/class-face-3.jpg') as Photo,
      require('@/assets/images/mock/class-face-4.jpg') as Photo,
      require('@/assets/images/mock/class-face-5.jpg') as Photo,
    ],
    more: 28,
  },
  feed: [
    {
      kind: 'question',
      id: 'q-plants',
      author: achieng,
      ago: '1h ago',
      tag: 'Question (P5 Science)',
      title: 'Why do plants need sunlight to grow?',
      prompt: 'Write a short explanation in 3–5 sentences.',
      image: require('@/assets/images/mock/net-plant.jpg') as Photo,
      answered: 32,
      due: nextAt(18),
    },
    {
      kind: 'project',
      id: 'p-environment',
      author: achieng,
      ago: '3h ago',
      tag: 'P5 Project',
      title: 'Our School Environment Project',
      body: 'Let’s work in groups to identify ways to keep our school clean and green.',
      image: require('@/assets/images/mock/net-recycle.jpg') as Photo,
    },
    {
      kind: 'resource',
      id: 'r-water-cycle',
      author: { name: 'Grace N.', context: 'Primary 5', avatar: require('@/assets/images/mock/pp-grace.png') as Photo },
      ago: '3h ago',
      tag: 'From a Fellow Learner',
      body: 'Here is my helpful note on the water cycle. I hope it helps our revision!',
      file: { name: 'The Water Cycle – Simple Notes (PDF)', size: '850 KB' },
      image: require('@/assets/images/mock/lib-c-water-cycle.png') as Photo,
      helpful: 46,
      comments: 12,
    },
  ],
  today: [
    { label: 'Ask & Answer Questions', done: true },
    { label: 'Work on Projects', done: true },
    { label: 'Work with Teachers', done: true },
    { label: 'Join Study Groups', done: false },
  ],
  badges: [
    { label: 'Active Learner', icon: 'award', earned: true },
    { label: 'Helpful Answerer', icon: 'star', earned: true },
    { label: 'Project Contributor', icon: 'trophy', earned: true },
  ],
};
