import type { ApiNetPost } from './from-api';
import { draftFor, homePosts, liveRight, peopleToMeet } from './live-feed';

const post = (id: number, extra: Partial<ApiNetPost>): ApiNetPost =>
  ({
    id,
    kind: 'post',
    scope: 'public',
    status: 'published',
    subject: '',
    title: '',
    body: '',
    created_at: '2026-11-08T04:00:00Z',
    due_at: null,
    author: { id: 1, name: 'A', role: 'teacher', place: '', photo_url: null },
    school: { id: 9, name: 'Riverside Secondary School', kind: 'secondary', verified: true },
    level_name: '',
    images: [],
    resource: null,
    answers_visible: 'open',
    likes: 0,
    helpfuls: 0,
    comments: 0,
    answers: 0,
    liked: false,
    helpful: false,
    saved: false,
    answered: false,
    following: false,
    shares: 0,
    concept: null,
    ...extra,
  }) as ApiNetPost;

describe("a live feed's right column", () => {
  const posts = [
    post(1, { body: 'Robotics! #STEMEducation #SchoolInnovation' }),
    post(2, { body: 'More #STEMEducation and #stemeducation' }),
    post(3, { kind: 'event', title: 'Open Day – Riverside Secondary', due_at: '2026-11-12T07:00:00Z', body: 'Tour our campus.' }),
    post(4, { kind: 'vacancy', title: 'Mathematics Teacher (Secondary)', body: 'Full-time · Kampala' }),
  ];

  it('counts hashtags across posts, most used first', () => {
    const trending = liveRight('learner', posts).find((c) => c.kind === 'trending');
    expect(trending).toEqual({ kind: 'trending', title: 'Trending in Education', tags: [{ tag: '#STEMEducation', posts: 2 }, { tag: '#SchoolInnovation', posts: 1 }] });
    expect(liveRight('teacher', posts).find((c) => c.kind === 'trending')?.title).toBe('Popular in Teaching');
  });

  it("uses Maple's own hashtag counts when it has them", () => {
    const tags = [{ tag: '#STEMEducation', posts: 2400 }];
    expect(liveRight('learner', posts, tags).find((c) => c.kind === 'trending')).toEqual({ kind: 'trending', title: 'Trending in Education', tags });
  });

  it('lists events with their dates, and teaching jobs for teachers', () => {
    expect(liveRight('parent', posts).find((c) => c.kind === 'events')).toEqual({
      kind: 'events',
      title: 'Upcoming Events',
      events: [{ month: 'NOV', day: '12', title: 'Open Day – Riverside Secondary', by: 'Riverside Secondary School' }],
    });
    expect(liveRight('teacher', posts).find((c) => c.kind === 'jobs')).toEqual({
      kind: 'jobs',
      title: 'Teaching Opportunities',
      jobs: [{ title: 'Mathematics Teacher (Secondary)', school: 'Riverside Secondary School' }],
    });
    expect(liveRight('learner', posts).some((c) => c.kind === 'jobs')).toBe(false);
    // A learner's home shows events under Events, not in its right column, as its design does.
    expect(liveRight('learner', posts).some((c) => c.kind === 'events')).toBe(false);
  });

  it('leaves out a card it has nothing for', () => {
    expect(liveRight('learner', [])).toEqual([]);
  });
});

describe("a home feed's posts", () => {
  it("leaves a learner's level questions, projects and classmates' posts to their learning space", () => {
    const mixed = [
      post(1, { kind: 'question', scope: 'maple_level' }),
      post(2, { kind: 'project', scope: 'maple_level' }),
      post(3, { kind: 'resource', scope: 'maple_level' }),
      post(4, {}),
      post(5, { kind: 'resource', scope: 'school_level' }),
      post(6, { scope: 'class' }),
    ];
    expect(homePosts('learner', mixed).map((p) => p.id)).toEqual([3, 4]);
    expect(homePosts('teacher', mixed)).toHaveLength(6);
  });

  it('keeps what a learner posted to their level, which the learning space has no place for', () => {
    const learners = post(7, { scope: 'school_level', school: null, author: { id: 5, name: 'Liam', role: 'student', place: '', photo_url: null } });
    expect(homePosts('learner', [learners]).map((p) => p.id)).toEqual([7]);
  });
});

describe('where a new post goes', () => {
  it("sends a learner's post to their level at their school, a teacher's to the teachers, a school's to everyone", () => {
    expect(draftFor('learner', { classes: [{ id: 1, institution: 4, class_level: 7 }], leads: [] })).toEqual({ kind: 'post', scope: 'school_level', school: 4, level: 7 });
    const classes = [{ id: 1, institution: 4, class_level: 2 }, { id: 2, institution: 5, class_level: 9 }];
    expect(draftFor('learner', { classes, leads: [] })).toMatchObject({ school: 5, level: 9 });
    expect(draftFor('teacher', { classes: [], leads: [] })).toEqual({ kind: 'post', scope: 'teachers' });
    expect(draftFor('school', { classes: [], leads: [4] })).toEqual({ kind: 'post', scope: 'public', as_school: 4 });
    expect(draftFor('learner', { classes: [], leads: [] })).toBeNull();
    expect(draftFor('parent', { classes: [], leads: [] })).toBeNull();
  });
});

describe("a learner's people to connect with", () => {
  it('shows the people Maple suggests, with their photos or a placeholder', () => {
    const card = peopleToMeet(
      [
        { id: 5, name: 'Samuel N.', role: 'Learner', place: 'Hillview Secondary', photo: '/api/v1/media/a/' },
        { id: 6, name: 'Ms. Wanjiku M.', role: 'Teacher', place: 'Greenfields School', photo: null },
      ],
      'http://api',
    );
    expect(card?.kind === 'people' && card.people.map((p) => [p.name, p.role, p.place])).toEqual([
      ['Samuel N.', 'Learner', 'Hillview Secondary'],
      ['Ms. Wanjiku M.', 'Teacher', 'Greenfields School'],
    ]);
    expect(card?.kind === 'people' && card.people[0].avatar).toEqual({ uri: 'http://api/api/v1/media/a/' });
    expect(peopleToMeet([], 'http://api')).toBeNull();
  });
});

describe("an event's host", () => {
  it("is Maple itself for Maple's own team's events", () => {
    const webinar = post(1, { kind: 'event', title: 'Using Projects', due_at: '2026-11-18T13:00:00Z', school: null, author: { id: 2, name: 'Amina Kato', role: 'admin', place: '', photo_url: null } });
    const card = liveRight('teacher', [webinar]).find((c) => c.kind === 'events');
    expect(card?.kind === 'events' && card.events[0].by).toBe('Maple School Network');
  });
});
