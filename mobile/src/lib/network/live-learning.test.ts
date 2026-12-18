import type { components } from '@/lib/api/schema';

import type { ApiNetPost } from './from-api';
import { homeClass, learnerSpaceFrom } from './live-learning';

const NOW = new Date('2026-11-08T10:00:00Z');

const post = (over: Partial<ApiNetPost>): ApiNetPost => ({
  id: 1,
  kind: 'question',
  scope: 'maple_level',
  class: null,
  status: 'published',
  subject: 'Science',
  title: 'Why do plants need sunlight to grow?',
  body: 'Write 3–5 sentences.',
  created_at: '2026-11-08T09:00:00Z',
  due_at: null,
  author: { id: 3, name: 'Ms. Achieng S.', role: 'teacher', place: 'Riverside Primary School', photo_url: null },
  school: null,
  level_name: 'Primary 5',
  images: [],
  resource: null,
  answers_visible: 'after_answer',
  likes: 0,
  helpfuls: 0,
  joins: 0,
  comments: 0,
  answers: 4,
  liked: false,
  helpful: false,
  saved: false,
  joined: false,
  answered: false,
  following: false,
  shares: 0,
  concept: null,
  ...over,
});

const cls = { title: 'P5 Blue', class_level_name: 'Primary 5', teacher_name: 'Ms. Achieng S.' };
const NOTHING: components['schemas']['NetworkLearning'] = {
  classmates: { count: 0, faces: [] },
  today: { answered: false, projects: false, teachers: false, groups: false },
  badges: { active: false, helpful: false, projects: false },
};
const parts = (posts: ApiNetPost[], space = NOTHING) => ({ name: 'Daniel Okello', school: 'Riverside Primary School', cls, posts, space, hero: 1, apiBase: 'http://api', now: NOW });

describe("a real learner's learning space", () => {
  it('names the learner, their level and class the way the design does', () => {
    const home = learnerSpaceFrom(parts([]));
    expect(home.learner).toMatchObject({ name: 'Daniel Okello', short: 'Daniel O.', level: 'Primary 5' });
    expect(home.school).toBe('Riverside Primary School');
    expect(home.className).toBe('My Class – Primary 5');
    expect(home.teacher).toBe('Ms. Achieng S.');
    expect(home.classmates.faces).toHaveLength(0);
  });

  it("counts open questions the learner hasn't answered, and those their teachers set", () => {
    const home = learnerSpaceFrom(
      parts([
        post({ id: 1 }),
        post({ id: 2, answered: true }),
        post({ id: 3, due_at: '2026-11-08T08:00:00Z' }),
        post({ id: 4, author: { id: 5, name: 'Grace N.', role: 'student', place: '', photo_url: null } }),
      ]),
    );
    expect(home.openQuestions).toBe(2);
    expect(home.questionsForMe).toBe(1);
    expect(home.feed.map((x) => x.id)).toEqual(['1', '2', '3', '4']);
  });

  it("ticks off today and earns badges from what Maple says the learner did, with the design's labels", () => {
    const none = learnerSpaceFrom(parts([post({})]));
    expect(none.today.map((t) => t.label)).toEqual(['Ask & Answer Questions', 'Work on Projects', 'Work with Teachers', 'Join Study Groups']);
    expect(none.badges.map((b) => b.label)).toEqual(['Active Learner', 'Helpful Answerer', 'Project Contributor']);
    expect(none.today.every((t) => !t.done)).toBe(true);
    expect(none.badges.every((b) => !b.earned)).toBe(true);
    const busy = learnerSpaceFrom(
      parts([], { ...NOTHING, today: { answered: true, projects: true, teachers: true, groups: false }, badges: { active: true, helpful: true, projects: false } }),
    );
    expect(busy.today.filter((t) => t.done).map((t) => t.label)).toEqual(['Ask & Answer Questions', 'Work on Projects', 'Work with Teachers']);
    expect(busy.badges.filter((b) => b.earned).map((b) => b.label)).toEqual(['Active Learner', 'Helpful Answerer']);
  });

  it("pictures the learner's classmates with how many more there are, and the learner's own photo", () => {
    const home = learnerSpaceFrom({ ...parts([], { ...NOTHING, classmates: { count: 33, faces: ['/api/v1/media/a/', '/api/v1/media/b/'] } }), photo: { uri: 'http://api/me.jpg' } });
    expect(home.classmates).toEqual({ faces: [{ uri: 'http://api/api/v1/media/a/' }, { uri: 'http://api/api/v1/media/b/' }], more: 31 });
    expect(home.learner.avatar).toEqual({ uri: 'http://api/me.jpg' });
  });

  it('copes with a learner who is in no class yet', () => {
    const home = learnerSpaceFrom({ ...parts([]), cls: null, school: '' });
    expect(home.learner.level).toBe('');
    expect(home.className).toBe('My Class');
    expect(home.teacher).toBeUndefined();
  });
});

describe("the learner's own class", () => {
  it('is the one at their highest level, not an old or extra class listed first', () => {
    const classes = [
      { id: 10, class_level: 4, title: 'Biology Live Classes' },
      { id: 3, class_level: 13, title: 'Form 3 Advanced Maths' },
      { id: 1, class_level: 12, title: 'O-Level Mathematics' },
      { id: 4, class_level: 13, title: 'Form 3 Physics' },
    ];
    expect(homeClass(classes)?.id).toBe(3);
    expect(homeClass([])).toBeUndefined();
  });
});
