import { iconArt } from '@/components/picture';

import { agoLabel, type ApiNetPost, feedPostFrom, learnerItemFrom } from './from-api';

const NOW = new Date('2026-11-08T10:00:00Z');

const base: ApiNetPost = {
  id: 7,
  kind: 'post',
  scope: 'public',
  class: null,
  status: 'published',
  subject: '',
  title: '',
  body: 'Our Robotics Team has qualified for the National STEM Challenge!',
  created_at: '2026-11-08T04:00:00Z',
  due_at: null,
  author: { id: 3, name: 'Jane Head', role: 'teacher', place: 'Riverside Secondary School', photo_url: null },
  school: { id: 9, name: 'Riverside Secondary School', kind: 'secondary', verified: true },
  level_name: '',
  images: ['/api/v1/media/a/?sig=1', '/api/v1/media/b/?sig=2'],
  resource: null,
  answers_visible: 'after_answer',
  likes: 512,
  helpfuls: 0,
  joins: 0,
  comments: 64,
  answers: 0,
  liked: false,
  helpful: false,
  saved: false,
  joined: false,
  answered: false,
  following: false,
  shares: 0,
  concept: null,
};

describe('how long ago', () => {
  it('reads like the designs', () => {
    expect(agoLabel('2026-11-08T09:59:30Z', NOW)).toBe('Just now');
    expect(agoLabel('2026-11-08T09:20:00Z', NOW)).toBe('40m ago');
    expect(agoLabel('2026-11-08T06:00:00Z', NOW)).toBe('4h ago');
    expect(agoLabel('2026-11-07T06:00:00Z', NOW)).toBe('1d ago');
    expect(agoLabel('2026-10-20T06:00:00Z', NOW)).toBe('Tue 20 Oct');
  });
});

describe('an API post as a feed card', () => {
  it("draws a school's post as the school, with its photos and Follow", () => {
    const p = feedPostFrom(base, 'http://api', NOW);
    expect(p).toMatchObject({
      id: '7',
      ago: '6h ago',
      follow: true,
      author: { name: 'Riverside Secondary School', verified: true, context: 'Secondary School', school: true },
      media: { kind: 'grid', images: [{ uri: 'http://api/api/v1/media/a/?sig=1' }, { uri: 'http://api/api/v1/media/b/?sig=2' }] },
      reactions: 512,
      comments: 64,
    });
    expect(p.topics).toEqual(expect.arrayContaining(['schools', 'secondary']));
    expect(p.author.schoolId).toBe(9);
  });

  it('remembers what the viewer already did with it', () => {
    expect(feedPostFrom({ ...base, liked: true, saved: true, following: true }, 'http://api', NOW)).toMatchObject({ liked: true, saved: true, following: true });
  });

  it("draws a teacher's concept map with its notes, and counts the post's shares", () => {
    const concept = { centre: 'Ecosystems', nodes: [{ label: 'Food Chains', tone: 'rose' as const }, { label: 'Energy Flow', tone: 'amber' as const }] };
    const resource = { name: 'Ecosystems: Revision Notes (PDF)', size: '1.2 MB', kind: 'Study Resource', url: null };
    const p = feedPostFrom({ ...base, kind: 'resource', school: null, images: [], resource, concept, shares: 37 }, 'http://api', NOW);
    expect(p.media).toEqual({ kind: 'concept', ...concept, resource: { name: resource.name, size: resource.size, kind: resource.kind } });
    expect(p.shares).toBe(37);
  });

  it('marks a teacher, a teaching idea and its attachment', () => {
    const idea: ApiNetPost = {
      ...base,
      kind: 'idea',
      title: 'Active Learning in Large Classes',
      school: null,
      images: [],
      resource: { name: 'Think-Pair-Share: Classroom Guide (PDF)', size: '1.4 MB', kind: 'Teaching Strategy', url: '/api/v1/media/c/?sig=3' },
      author: { ...base.author, photo_url: '/api/v1/media/face/?sig=4' },
    };
    const p = feedPostFrom(idea, 'http://api', NOW);
    expect(p.author).toMatchObject({ name: 'Jane Head', badge: 'Teacher', context: 'Riverside Secondary School', avatar: { uri: 'http://api/api/v1/media/face/?sig=4' } });
    expect(p.chip).toEqual({ label: 'Teaching Idea', icon: 'chart', tone: 'blue' });
    expect(p.media).toEqual({ kind: 'resource', resource: { name: 'Think-Pair-Share: Classroom Guide (PDF)', size: '1.4 MB', kind: 'Teaching Strategy' } });
    expect(p.topics).toEqual(expect.arrayContaining(['teachers', 'ideas', 'resources']));
  });

  it("shows a learner's question to teachers with its answers, and a teacher's own question with the way to its answers", () => {
    const fromLearner: ApiNetPost = { ...base, kind: 'question', school: null, images: [], answers: 42, author: { ...base.author, role: 'student', name: 'Form 3 Science Group' } };
    expect(feedPostFrom(fromLearner, 'http://api', NOW)).toMatchObject({ chip: { label: 'Question from Learners' }, media: { kind: 'question', answers: 42 } });
    const own: ApiNetPost = { ...base, kind: 'question', school: null, images: [], answers: 24, subject: 'Science', level_name: 'P5' };
    expect(feedPostFrom(own, 'http://api', NOW, 3)).toMatchObject({ media: { kind: 'responses', count: 24, action: 'View & Give Feedback' } });
  });

  it("says a learner's own post is waiting for a moderator", () => {
    const held: ApiNetPost = { ...base, status: 'pending', school: null, images: [], author: { ...base.author, role: 'student' } };
    expect(feedPostFrom(held, 'http://api', NOW).chip).toMatchObject({ label: 'Waiting for a moderator', tone: 'amber' });
  });

  it('draws someone without a photo as an icon', () => {
    const p = feedPostFrom({ ...base, school: null }, 'http://api', NOW);
    expect(p.author.avatar).toEqual(iconArt('person', 'slate'));
  });
});

describe('an API post in the learning space', () => {
  it('turns a teacher question into one to answer', () => {
    const q: ApiNetPost = { ...base, kind: 'question', school: null, images: ['/i/?s=1'], subject: 'Science', level_name: 'P5', title: 'Why do plants need sunlight to grow?', body: 'Write 3–5 sentences.', answers: 32, due_at: '2026-11-08T15:00:00Z' };
    expect(learnerItemFrom(q, 'http://api', NOW)).toMatchObject({ kind: 'question', id: '7', tag: 'Question (P5 Science)', title: 'Why do plants need sunlight to grow?', prompt: 'Write 3–5 sentences.', answered: 32, due: '2026-11-08T15:00:00Z', image: { uri: 'http://api/i/?s=1' } });
  });
  it("turns a project and a classmate's notes into their cards", () => {
    expect(learnerItemFrom({ ...base, kind: 'project', school: null, level_name: 'P5', title: 'Environment' }, 'http://api', NOW)).toMatchObject({ kind: 'project', tag: 'P5 Project' });
    const notes: ApiNetPost = { ...base, school: null, images: [], helpfuls: 46, resource: { name: 'Water Cycle (PDF)', size: '850 KB', kind: 'Notes', url: null }, author: { ...base.author, role: 'student', place: '' }, level_name: 'P5' };
    expect(learnerItemFrom(notes, 'http://api', NOW)).toMatchObject({ kind: 'resource', tag: 'From a Fellow Learner', helpful: 46, file: { name: 'Water Cycle (PDF)', size: '850 KB' } });
  });
  it("carries what this learner has already done with each post", () => {
    const joined = learnerItemFrom({ ...base, kind: 'project', school: null, joined: true, saved: true }, 'http://api', NOW);
    expect(joined?.mine).toEqual({ answered: false, joined: true, helpful: false, saved: true });
  });
  it("draws a school's vacancy with its closing day", () => {
    const job = feedPostFrom({ ...base, kind: 'vacancy', title: 'Mathematics Teacher (Secondary)', body: 'Full-time · Kampala.', due_at: '2026-11-30T14:00:00Z' }, 'http://api', NOW);
    expect(job.media).toEqual({ kind: 'vacancy', title: 'Mathematics Teacher (Secondary)', meta: 'Full-time · Kampala. · Apply by: Mon 30 Nov', action: 'Apply Now' });
  });
});
