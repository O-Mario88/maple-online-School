import { gridOf, postsFor, type FeedPost, trendLabel } from './feed';

const post = (id: string, topics: FeedPost['topics']): FeedPost => ({ id, topics }) as FeedPost;

describe('a post photo grid', () => {
  it('shows one large photo, two beside it, and how many more', () => {
    expect(gridOf([1, 2, 3, 4, 5, 6, 7, 8, 9])).toEqual({ lead: 1, side: [2, 3], more: 6 });
    expect(gridOf([1, 2])).toEqual({ lead: 1, side: [2], more: 0 });
    expect(gridOf([1])).toEqual({ lead: 1, side: [], more: 0 });
  });
});

describe('the feed tabs', () => {
  const posts = [post('a', ['schools']), post('b', ['teachers', 'following']), post('c', ['events'])];

  it('shows every post on the first tab and the matching ones on the others', () => {
    expect(postsFor(posts, 'all').map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(postsFor(posts, 'following').map((p) => p.id)).toEqual(['b']);
    expect(postsFor(posts, 'schools').map((p) => p.id)).toEqual(['a']);
    expect(postsFor(posts, 'opportunities')).toEqual([]);
  });
});

describe('trending', () => {
  it('writes post counts the short way', () => {
    expect(trendLabel(2400)).toBe('2.4K posts');
    expect(trendLabel(950)).toBe('950 posts');
    expect(trendLabel(1)).toBe('1 post');
  });
});
