import { answeredLine, dueLine, feedFor, type FeedItem, todayProgress } from './learner-home';

const q = (id: string): FeedItem => ({ kind: 'question', id }) as FeedItem;
const p = (id: string): FeedItem => ({ kind: 'project', id }) as FeedItem;
const r = (id: string): FeedItem => ({ kind: 'resource', id }) as FeedItem;

describe('the learner network feed', () => {
  const feed = [q('q1'), p('p1'), r('r1'), q('q2')];

  it('shows everything for me, and one kind on each other tab', () => {
    expect(feedFor(feed, 'for-me').map((x) => x.id)).toEqual(['q1', 'p1', 'r1', 'q2']);
    expect(feedFor(feed, 'questions').map((x) => x.id)).toEqual(['q1', 'q2']);
    expect(feedFor(feed, 'projects').map((x) => x.id)).toEqual(['p1']);
    expect(feedFor(feed, 'resources').map((x) => x.id)).toEqual(['r1']);
  });
});

describe('a question line', () => {
  it('counts the learners who answered, and invites the first', () => {
    expect(answeredLine(32)).toBe('32 learners have answered');
    expect(answeredLine(1)).toBe('1 learner has answered');
    expect(answeredLine(0)).toBe('Be the first to answer');
  });

  it("says when it's due on the school's clock", () => {
    const now = new Date('2026-11-07T06:00:00Z'); // 09:00 Kampala, Saturday
    expect(dueLine('2026-11-07T15:00:00Z', now)).toBe('Due today, 6:00 PM');
    expect(dueLine('2026-11-08T09:00:00Z', now)).toBe('Due tomorrow, 12:00 PM');
    expect(dueLine('2026-11-12T09:00:00Z', now)).toBe('Due Thu 12 Nov, 12:00 PM');
    expect(dueLine('2026-11-06T09:00:00Z', now)).toBe('Closed');
    expect(dueLine(null, now)).toBeNull();
  });
});

describe("today's learning space", () => {
  it('counts what is done', () => {
    expect(todayProgress([{ label: 'a', done: true }, { label: 'b', done: false }, { label: 'c', done: true }])).toEqual({ done: 2, total: 3 });
  });
});
