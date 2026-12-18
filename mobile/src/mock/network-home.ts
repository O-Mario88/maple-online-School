/**
 * Sample data for the learner's School Network home (the Nov 2026 "Learn · Ask · Answer · Explore
 * Together" design): Daniel in S3 at Kampala Hill School, as his account and Passport say, his level's
 * teacher questions, an S3 project and a classmate's notes. Everything is for S3 only. Illustrative.
 */
import type { LearnerNetworkHome } from '@/lib/network/learner-home';

import { photos } from './photos';

type Photo = number;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The next time it is this hour in Kampala (today, or tomorrow once it has passed), whenever the sample is opened. */
export function nextAt(hour: number): string {
  const at = (d: Date) => `${new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kampala' }).format(d)}T${String(hour).padStart(2, '0')}:00:00+03:00`;
  const now = new Date();
  const today = at(now);
  return new Date(today) > now ? today : at(new Date(now.getTime() + DAY_MS));
}

// Daniel's teacher who asks the plants question and sets the project: Sarah N., the design teacher, as the teacher pages show her.
const sarah = { name: 'Sarah N.', badge: 'Teacher', context: 'Kampala Hill School', avatar: photos.teacherHome.sarah };

export const networkHome: LearnerNetworkHome = {
  learner: { name: 'Daniel Okello', short: 'Daniel O.', level: 'S3', avatar: require('@/assets/images/mock/pp-daniel.png') as Photo },
  school: 'Kampala Hill School',
  hero: require('@/assets/images/network-learner-hero.jpg') as Photo,
  openQuestions: 6,
  questionsForMe: 3,
  className: 'My Class – S3',
  classmates: {
    faces: [
      require('@/assets/images/mock/class-face-1.jpg') as Photo,
      require('@/assets/images/mock/class-face-2.jpg') as Photo,
      require('@/assets/images/mock/class-face-3.jpg') as Photo,
      require('@/assets/images/mock/class-face-4.jpg') as Photo,
      require('@/assets/images/mock/class-face-5.jpg') as Photo,
    ],
    more: 32,
  },
  feed: [
    {
      kind: 'question',
      id: 'q-plants',
      author: sarah,
      ago: '1h ago',
      tag: 'Question (S3 Science)',
      title: 'Why do plants need sunlight to grow?',
      prompt: 'Write a short explanation in 3–5 sentences.',
      image: require('@/assets/images/mock/net-plant.jpg') as Photo,
      answered: 32,
      due: nextAt(18),
    },
    {
      kind: 'project',
      id: 'p-environment',
      author: sarah,
      ago: '3h ago',
      tag: 'S3 Project',
      title: 'Our School Environment Project',
      body: 'Let’s work in groups to identify ways to keep our school clean and green.',
      image: require('@/assets/images/mock/net-recycle.jpg') as Photo,
    },
    {
      kind: 'resource',
      id: 'r-water-cycle',
      author: { name: 'Grace N.', context: 'S3', avatar: require('@/assets/images/mock/pp-grace.png') as Photo },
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
