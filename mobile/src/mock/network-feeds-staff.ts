/**
 * Sample data for School Network's school feed (reference 3) and teacher feed (reference 4), word for
 * word from the Nov 2026 references. The pages' fixed copy is lib/network/frames.ts. Illustrative.
 */
import type { FeedHome } from '@/lib/network/feed';
import { FEED_FRAMES, feedHome } from '@/lib/network/frames';

import { achieng, crestOf, gallery, img, PROFILE, riverside, riversideCard, trending } from './network-assets';

const school = { name: 'Riverside Secondary School', href: PROFILE, crest: img.crest };

/** Reference 3: a school's home feed, signed in as the school. */
export const schoolFeed: FeedHome = feedHome(FEED_FRAMES.school, {
  person: { name: 'Riverside Secondary School', role: 'School Admin', avatar: img.crest },
  account: { name: 'Riverside Secondary School', avatar: img.crest },
  school,
  posts: [
    {
      id: 'brookfield-science-fair',
      author: { name: 'Brookfield Primary School', verified: true, context: 'Primary School', avatar: crestOf.brookfield, school: true },
      ago: '6h ago',
      follow: true,
      body: 'Our Year 6 learners had an amazing time at the Science Discovery Fair! 🧪✨\nA big thank you to our teachers, parents, and partners for making it such a success.',
      media: { kind: 'grid', images: [img.fair, img.robotics, img.campus, ...gallery.slice(0, 6)] },
      reactions: 420,
      comments: 48,
      shares: 62,
      topics: ['primary'],
    },
    {
      id: 'riverside-robotics-regional',
      author: riverside,
      ago: '1d ago',
      follow: true,
      body: 'Proud moment for our Robotics Team! 🏆\nWe’ve qualified for the National STEM Challenge after an outstanding performance in the regional round. Well done, team!',
      media: { kind: 'grid', images: [img.robotics, img.trophy] },
      reactions: 376,
      comments: 39,
      shares: 51,
      topics: ['secondary'],
    },
  ],
  right: [
    {
      kind: 'suggested',
      title: 'Suggested to Follow',
      schools: [
        { name: 'Hillview Secondary School', kind: 'Secondary School', note: 'Following by 12 schools', crest: crestOf.hillview },
        { name: 'Lakeside International Institute', kind: 'Institution', note: 'Following by 8 schools', crest: crestOf.lakeside },
        { name: 'Greenfields Primary School', kind: 'Primary School', note: 'Following by 15 schools', crest: crestOf.greenfields },
      ],
    },
    {
      kind: 'events',
      title: 'Upcoming Events',
      events: [
        { month: 'NOV', day: '12', title: 'Open Day – Riverside Secondary', by: 'Riverside Secondary School' },
        { month: 'NOV', day: '18', title: 'STEM Innovation Showcase', by: 'Lakeside International Institute' },
      ],
    },
    {
      kind: 'insights',
      title: 'Network Insights',
      sub: 'Your school’s visibility this month',
      stats: [
        { value: '12,480', label: 'Post views', icon: 'eye', change: '+28%' },
        { value: '1,320', label: 'Profile visits', icon: 'person', change: '+17%' },
        { value: '86', label: 'New followers', icon: 'people', change: '+24%' },
      ],
    },
  ],
});

/** Reference 4: a teacher's home feed. */
export const teacherFeed: FeedHome = feedHome(FEED_FRAMES.teacher, {
  person: { name: 'Ms. Achieng S.', role: 'Teacher', avatar: img.achieng },
  school,
  posts: [
    {
      id: 'achieng-think-pair-share',
      author: achieng,
      ago: '3h ago',
      chip: { label: 'Teaching Idea', icon: 'chart', tone: 'blue' },
      title: 'Active Learning in Large Classes',
      body: 'Here’s a strategy I’ve been using to boost engagement in larger classes — the Think-Pair-Share model with subject-specific prompts. It’s simple, inclusive, and has improved participation and understanding. What strategies work for you?',
      media: { kind: 'resource', resource: { name: 'Think-Pair-Share: Classroom Guide (PDF)', size: '1.4 MB', kind: 'Teaching Strategy' }, image: img.classroom },
      reactions: 328,
      comments: 54,
      shares: 76,
      topics: ['ideas', 'resources', 'my-school'],
    },
    {
      id: 'form3-photosynthesis',
      author: { name: 'Form 3 Science Group', context: 'Riverside Secondary School', avatar: img.faces[0] },
      ago: '5h ago',
      chip: { label: 'Question from Learners', icon: 'help', tone: 'blue' },
      body: 'Why does the rate of photosynthesis increase with light intensity, and does it keep increasing indefinitely?',
      media: { kind: 'question', answers: 42, last: 'Mr. Otieno (Teacher) 1h ago', faces: img.faces },
      reactions: 0,
      comments: 0,
      shares: 0,
      topics: ['from-learners', 'my-school'],
    },
  ],
  right: [
    { kind: 'school', school: riversideCard('Apply for a Teaching Position', ['View School Profile', 'Admissions Info'], false) },
    {
      kind: 'jobs',
      title: 'Teaching Opportunities',
      jobs: [
        { title: 'Mathematics Teacher (Secondary)', school: 'Riverside Secondary School', place: 'Nairobi' },
        { title: 'Science Teacher (A Level)', school: 'Lakeside International Institute', place: 'Mombasa' },
        { title: 'ICT & Innovation Teacher', school: 'Hillview Academy', place: 'Kampala' },
      ],
    },
    trending('Popular in Teaching', [
      ['#ClassroomManagement', 3400],
      ['#LearnerEngagement', 2800],
      ['#AssessmentStrategies', 2100],
      ['#PerformanceImprovement', 1900],
      ['#EdTechInTheClassroom', 4300],
    ]),
  ],
});
