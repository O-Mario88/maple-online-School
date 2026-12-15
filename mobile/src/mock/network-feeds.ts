/**
 * Sample data for School Network's learner feed (reference 1) and community home with the role
 * switcher (reference 2), word for word from the Nov 2026 references. The pages' fixed copy is
 * lib/network/frames.ts. Illustrative.
 */
import type { FeedHome } from '@/lib/network/feed';
import { FEED_FRAMES, feedHome } from '@/lib/network/frames';

import { achieng, crestOf, gallery, img, PROFILE, riverside, riversideCard, trending } from './network-assets';

const school = { name: 'Riverside Secondary School', href: PROFILE, crest: img.crest };

/** Reference 1: the learner's home feed. */
export const learnerFeed: FeedHome = feedHome(FEED_FRAMES.learner, {
  person: { name: 'Daniel Okello', role: 'Learner', avatar: img.daniel },
  school,
  posts: [
    {
      id: 'achieng-concepts',
      author: achieng,
      ago: '4h ago',
      body: 'Quick revision tip for IGCSE Biology: Use concept maps to link ideas across topics. Here’s a simple example to help you get started. 🌱🧪',
      media: {
        kind: 'concept',
        centre: 'Ecosystems',
        nodes: [
          { label: 'Biotic Factors', tone: 'green' },
          { label: 'Abiotic Factors', tone: 'blue' },
          { label: 'Food Chains', tone: 'rose' },
          { label: 'Energy Flow', tone: 'amber' },
          { label: 'Biodiversity', tone: 'rose' },
        ],
        resource: { name: 'Ecosystems: Revision Notes (PDF)', size: '1.2 MB', kind: 'Study Resource' },
      },
      reactions: 256,
      comments: 42,
      shares: 37,
      topics: ['teachers', 'learning', 'following'],
    },
    {
      id: 'riverside-robotics',
      author: riverside,
      ago: '6h ago',
      follow: true,
      body: 'Our Robotics Team has qualified for the National STEM Challenge! 🏆\nProud of our learners for their creativity, teamwork and innovation.',
      media: { kind: 'grid', images: [img.robotics, img.trophy] },
      reactions: 512,
      comments: 64,
      shares: 88,
      topics: ['schools', 'following'],
    },
  ],
  right: [
    { kind: 'school', school: riversideCard('Apply Now', ['View Profile', 'Virtual Tour', 'Admissions Info'], true) },
    {
      kind: 'people',
      title: 'People to Connect With',
      people: [
        { name: 'Samuel N.', role: 'Learner', place: 'Hillview Secondary', avatar: img.samuel },
        { name: 'Ms. Wanjiku M.', role: 'Teacher', place: 'Greenfields School', avatar: img.wanjiku },
        { name: 'Amina K.', role: 'Learner', place: 'Lakeside Academy', avatar: img.amina },
      ],
    },
    trending('Trending in Education', [
      ['#STEMEducation', 2400],
      ['#SchoolInnovation', 1800],
      ['#LearnerLeadership', 1300],
      ['#UniversityPathways', 950],
    ]),
  ],
});

/** Reference 2: the community home, with the role switcher. */
export const communityFeed: FeedHome = feedHome(FEED_FRAMES.parent, {
  person: { name: 'Daniel Okello', role: 'Learner', avatar: img.daniel },
  school,
  posts: [
    {
      id: 'riverside-stem-top5',
      author: riverside,
      ago: '6h ago',
      follow: true,
      body: 'Our learners represented us at the National STEM Challenge and emerged among the top 5!\nA great example of curiosity, teamwork and innovation in action. 🚀🏆',
      media: { kind: 'grid', images: gallery },
      reactions: 842,
      comments: 96,
      shares: 124,
      topics: ['schools', 'following', 'learning'],
    },
    {
      id: 'lakeside-intake',
      author: { name: 'Lakeside International Institute', verified: true, context: 'Institution', avatar: crestOf.lakeside, school: true },
      ago: '1d ago',
      follow: true,
      body: 'Applications for our 2026 intake are now open! 🎓\nJoin a globally connected institution shaping future-ready leaders.',
      media: { kind: 'image', image: img.campus },
      reactions: 318,
      comments: 41,
      shares: 57,
      topics: ['institutions', 'opportunities'],
    },
  ],
  right: [
    {
      kind: 'suggested',
      title: 'Suggested for You',
      schools: [
        { name: 'Hillview Primary School', kind: 'Primary School', place: 'Kampala', crest: crestOf.hillview },
        { name: 'Bright Futures Academy', kind: 'Secondary School', place: 'Nairobi', crest: crestOf.bright },
        { name: 'East Africa University', kind: 'Institution', place: 'Kigali', crest: crestOf.eau },
      ],
    },
    {
      kind: 'events',
      title: 'Upcoming Events',
      events: [
        { month: 'NOV', day: '15', title: 'Inter-School Science Fair', by: 'Hosted by Greenfields Secondary' },
        { month: 'NOV', day: '28', title: 'Education & Careers Expo', by: 'By Maple School Network' },
      ],
    },
    trending('Trending in Education', [
      ['#STEMEducation', 2400],
      ['#SchoolInnovation', 1800],
      ['#LearnerLeadership', 1300],
      ['#EducationForAll', 3900],
      ['#CareersInTech', 2100],
    ]),
  ],
});
