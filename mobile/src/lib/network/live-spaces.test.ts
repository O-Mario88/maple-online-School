import type { ApiNetPost } from './from-api';
import { schoolSpaceFrom, teacherSpaceFrom } from './live-spaces';

const NOW = new Date('2026-11-08T10:00:00Z');
const ME = 3;

const post = (over: Partial<ApiNetPost>): ApiNetPost => ({
  id: 1,
  kind: 'question',
  scope: 'maple_level',
  class: null,
  status: 'published',
  subject: 'Science',
  title: 'Question for P5 Science',
  body: 'Why do plants need sunlight to grow?',
  created_at: '2026-11-08T08:00:00Z',
  due_at: null,
  author: { id: ME, name: 'Ms. Achieng S.', role: 'teacher', place: 'Riverside Primary School', photo_url: null },
  school: null,
  level_name: 'Primary 5',
  images: [],
  resource: null,
  answers_visible: 'after_answer',
  likes: 0,
  helpfuls: 0,
  joins: 0,
  comments: 0,
  answers: 0,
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

const riverside = { id: 9, name: 'Riverside Secondary School', kind: 'secondary', verified: true };
const classes = [
  { id: 1, title: 'P5 Science', class_level_name: 'Primary 5', subject_name: 'Science' },
  { id: 2, title: 'P5 Maths', class_level_name: 'Primary 5', subject_name: '' },
];
const insights = (home: ReturnType<typeof teacherSpaceFrom>) => {
  const card = home.right.find((c) => c.kind === 'insights');
  return card?.kind === 'insights' ? card : null;
};

describe("a real teacher's space", () => {
  const home = teacherSpaceFrom({
    me: ME,
    name: 'Achieng Sarah',
    classes,
    learners: { 1: Array.from({ length: 32 }, (_, i) => 100 + i) },
    unread: 2,
    posts: [
      post({ id: 1, answers: 24 }),
      post({ id: 2, due_at: '2026-11-07T10:00:00Z', answers: 5 }),
      post({ id: 3, kind: 'project', title: 'Plants project' }),
      post({ id: 4, kind: 'idea', author: { id: 8, name: 'Mr. Otieno K.', role: 'teacher', place: 'Hillview', photo_url: null } }),
      post({ id: 5, kind: 'event', school: riverside, title: 'Open Day', due_at: '2026-11-12T07:00:00Z' }),
    ],
    apiBase: 'http://api',
    now: NOW,
  });

  it("greets the teacher with the design's tiles: their learners, open questions, projects and participation", () => {
    expect(insights(home)?.title).toBe('Welcome, Achieng 👋');
    // Participation: the 29 answers to their 2 questions, out of one from each of their 32 learners per question.
    expect(insights(home)?.stats.map((s) => [s.label, s.value])).toEqual([
      ['My Learners', '32'],
      ['Active Questions', '1'],
      ['Projects', '1'],
      ['Participation', '45%'],
    ]);
    expect(home.nav[0].items.find((i) => i.key === 'qa')?.count).toBe(1);
    expect(home.nav[0].items.find((i) => i.key === 'messages')?.count).toBe(2);
  });

  it('counts each learner once, though they sit in more than one of the teacher’s classes', () => {
    const shared = teacherSpaceFrom({
      me: ME,
      name: 'Sarah N.',
      classes: [...classes, { id: 3, title: 'Cohort A', class_level_name: 'Senior 3', subject_name: '' }],
      learners: { 1: [1, 2, 3], 2: [2, 3, 4], 3: [5] },
      posts: [],
      apiBase: '',
      now: NOW,
    });
    expect(insights(shared)?.stats[0]).toMatchObject({ label: 'My Learners', value: '5' });
    expect(shared.strip?.items.map((i) => i.sub)).toEqual(['3 learners', '3 learners', '1 learner']);
  });

  it('measures participation against the learners each question was asked of', () => {
    // A class question reaches its class (4 learners); a level question reaches all 6 of the teacher's learners.
    const asked = teacherSpaceFrom({
      me: ME,
      name: 'Sarah N.',
      classes,
      learners: { 1: [1, 2, 3, 4], 2: [3, 4, 5, 6] },
      posts: [post({ id: 1, scope: 'class', class: 1, answers: 4 }), post({ id: 2, answers: 2 })],
      apiBase: '',
      now: NOW,
    });
    expect(insights(asked)?.stats[3]).toMatchObject({ label: 'Participation', value: '60%' });
  });

  it('counts every one of their own posts, not only those on the feed’s page', () => {
    const counted = teacherSpaceFrom({
      me: ME,
      name: 'Sarah N.',
      classes,
      learners: { 1: [1, 2] },
      posts: [post({ id: 1 })],
      own: [post({ id: 1 }), post({ id: 2 }), post({ id: 3 }), post({ id: 4, kind: 'project' })],
      apiBase: '',
      now: NOW,
    });
    expect(insights(counted)?.stats.slice(1, 3).map((s) => s.value)).toEqual(['3', '1']);
    expect(counted.posts.map((p) => p.id)).toEqual(['1']);
  });

  it("lists their classes and leaves schools' marketing out of the teaching feed", () => {
    expect(home.strip?.items).toEqual([
      { title: 'P5 Science', sub: '32 learners', icon: 'people' },
      { title: 'P5 Maths', sub: 'Primary 5', icon: 'people' },
    ]);
    const events = home.right.find((c) => c.kind === 'events');
    expect(events?.kind === 'events' && events.title).toBe('Upcoming PD & Events');
  });

  it('puts Teaching Opportunities above Upcoming PD & Events, as its design does', () => {
    const withJobs = teacherSpaceFrom({
      me: ME,
      name: 'Sarah N.',
      classes: [],
      learners: {},
      posts: [
        post({ id: 90, kind: 'event', school: riverside, title: 'Open Day', due_at: '2026-12-21T09:00:00Z' }),
        post({ id: 91, kind: 'vacancy', school: riverside, title: 'Mathematics Teacher (Secondary)' }),
      ],
      apiBase: '',
      now: NOW,
    });
    expect(withJobs.right.map((c) => c.kind)).toEqual(['insights', 'jobs', 'events']);
    expect(home.posts.map((p) => p.id)).toEqual(['1', '2', '3', '4']);
    expect(home.posts[0].media).toMatchObject({ kind: 'responses', count: 24 });
  });

  it('has no classes row for a teacher with no classes yet', () => {
    expect(teacherSpaceFrom({ me: ME, name: 'New Teacher', classes: [], learners: {}, posts: [], apiBase: '', now: NOW }).strip).toBeUndefined();
    const fresh = insights(teacherSpaceFrom({ me: ME, name: 'New Teacher', classes: [], learners: {}, posts: [], apiBase: '', now: NOW }));
    expect(fresh?.stats.map((s) => s.value)).toEqual(['0', '0', '0', '–']);
  });
});

describe("a real school's space", () => {
  const home = schoolSpaceFrom({
    school: riverside,
    posts: [post({ id: 1, kind: 'post', school: riverside, likes: 10, comments: 3 }), post({ id: 2, kind: 'event', school: riverside, likes: 5, comments: 1 }), post({ id: 3, kind: 'idea' })],
    apiBase: 'http://api',
    now: NOW,
  });

  it("shows only the school's own posts and their reach", () => {
    expect(home.person).toMatchObject({ name: 'Riverside Secondary School', role: 'School Admin' });
    expect(home.account).toMatchObject({ role: 'School Account' });
    expect(home.posts.map((p) => p.id)).toEqual(['1', '2']);
    const card = home.right.find((c) => c.kind === 'insights');
    expect(card?.kind === 'insights' && card.stats.map((s) => [s.label, s.value])).toEqual([
      ['Posts', '2'],
      ['Reactions', '15'],
      ['Comments', '4'],
    ]);
  });

  it("links its menu's School Profile to its listed profile", () => {
    const listed = schoolSpaceFrom({ school: riverside, posts: [], profile: '/network/schools/riverside-secondary', apiBase: '', now: NOW });
    expect(listed.nav[0].items.find((i) => i.key === 'profile')?.href).toBe('/network/schools/riverside-secondary');
  });

  it('draws its pathway with its own name', () => {
    const card = home.right.find((c) => c.kind === 'pathway');
    expect(card?.kind === 'pathway' && card.steps[1].label).toBe('Riverside Secondary School');
  });
});
