import { libraryHubFrom, SHELF_LEVELS, shelfLevel } from './hub-from-api';
import type { AssignedReading, ContinueItem, LibraryItem } from './library';

const item = (id: string, over: Partial<LibraryItem> = {}): LibraryItem => ({
  id,
  title: `Item ${id}`,
  description: '',
  content_type: 'textbook',
  owner_type: 'institution',
  visibility_scope: 'institution',
  publication_status: 'published',
  moderation_status: 'approved',
  rejection_reason: '',
  file_url: null,
  external_url: `https://example.org/${id}`,
  language: 'en',
  is_featured: false,
  created_at: '2026-10-01T09:00:00Z',
  updated_at: '2026-10-01T09:00:00Z',
  published_at: '2026-10-01T09:00:00Z',
  uploaded_by: 3,
  uploader_name: 'Sarah N.',
  subject_name: 'Mathematics',
  topic_name: '',
  class_level_name: 'P6',
  cover: null,
  supplementary_topic: '',
  curriculum_version: '',
  outcomes: [],
  review_status: 'published',
  approved: false,
  review: null,
  parts: [],
  companion_book: null,
  review_stage: null,
  stage_reviews: [],
  ...over,
});

const progress = (id: string, pct: string): ContinueItem => ({ item: id, title: `Item ${id}`, content_type: 'textbook', external_url: '', file_url: null, completion_percentage: pct, last_position: 0 });

const assigned = (id: string, done: boolean): AssignedReading => ({
  id: `a-${id}`,
  student: 1,
  item: id,
  title: `Item ${id}`,
  content_type: 'textbook',
  external_url: '',
  file_url: null,
  required: true,
  note: '',
  due_date: null,
  completion_percentage: done ? '100' : '0',
  is_completed: done,
});

describe('shelfLevel', () => {
  it('names the API’s short levels as the library’s level buttons do', () => {
    expect(['P1', 'P6', 'S2', 'S6'].map(shelfLevel)).toEqual(['Primary 1', 'Primary 6', 'Senior 2', 'Senior 6']);
  });

  it('groups the nursery classes, keeps long names, and leaves an item for every level empty', () => {
    expect(['Baby Class', 'Top Class', 'Senior 2', ''].map(shelfLevel)).toEqual(['Nursery', 'Nursery', 'Senior 2', '']);
  });
});

describe('libraryHubFrom', () => {
  const items = [
    item('a', { is_featured: true, subject_name: 'Science', content_type: 'video', published_at: '2026-09-01T09:00:00Z' }),
    item('b', { published_at: '2026-10-20T09:00:00Z' }),
    item('c', { owner_type: 'platform_admin', subject_name: '', language: 'fr', class_level_name: '' }),
  ];
  const hub = libraryHubFrom({ items, continueReading: [progress('b', '40.00')], assigned: [assigned('c', true), assigned('a', false)], apiBase: 'http://api' });

  it('turns each item into a book that opens its link, with no made-up views or ratings', () => {
    const b = hub.books.find((x) => x.id === 'b');
    expect(b).toMatchObject({ title: 'Item b', subject: 'Mathematics', level: 'Primary 6', type: 'E-books', language: 'English', uploader: 'Sarah N.', cover: null, source: { href: 'https://example.org/b' } });
    expect(hub.books.find((x) => x.id === 'a')?.type).toBe('Videos');
  });

  it('marks an academically approved item, and only that one', () => {
    const shelf = libraryHubFrom({ items: [item('d', { approved: true }), item('e')], continueReading: [], assigned: [], apiBase: 'http://api' });
    expect(shelf.books.find((x) => x.id === 'd')?.approved).toBe(true);
    expect(shelf.books.find((x) => x.id === 'e')?.approved).toBe(false);
  });

  it('resolves uploaded thumbnails onto books and continue/completed side-panel items', () => {
    const withThumb = item('t1', { cover: '/api/v1/site/assets/library/p6-math.png' });
    const shelf = libraryHubFrom({
      items: [withThumb],
      continueReading: [progress('t1', '35.00')],
      assigned: [assigned('t1', true)],
      apiBase: 'https://api.maple.test',
    });
    const expected = { uri: 'https://api.maple.test/api/v1/site/assets/library/p6-math.png' };
    expect(shelf.books[0]?.cover).toEqual(expected);
    expect(shelf.continue[0]?.thumb).toEqual(expected);
    expect(shelf.completed[0]?.thumb).toEqual(expected);
  });

  it('files an item without a subject under General and names Maple as the publisher of its own items', () => {
    const c = hub.books.find((x) => x.id === 'c');
    expect(c).toMatchObject({ subject: 'General', tag: 'General', publisher: 'Maple', language: 'French', level: '' });
    expect(hub.books.find((x) => x.id === 'b')?.publisher).toBe('Your school');
  });

  it('counts the real subjects, each with a vector icon', () => {
    expect(hub.subjects.map((s) => [s.name, s.count])).toEqual([
      ['Mathematics', '1 resource'],
      ['Science', '1 resource'],
      ['General', '1 resource'],
    ]);
    expect(hub.subjects.every((s) => typeof s.icon === 'string')).toBe(true);
  });

  it('recommends featured items first, and lists the newest as new arrivals', () => {
    expect(hub.recommended[0]).toBe('a');
    expect(hub.newArrivals.slice(0, 2)).toEqual(['b', 'c']);
  });

  it('shelves reading the learner’s teachers set as teacher picks, and has no popular shelf without usage figures', () => {
    expect(hub.teacherPicks).toEqual(['c', 'a']);
    expect(hub.popular).toEqual([]);
  });

  it('continues unfinished reading at its progress and lists finished reading as completed', () => {
    expect(hub.continue).toEqual([{ id: 'b', progress: 0.4, thumb: null }]);
    expect(hub.completed.map((c) => c.id)).toEqual(['c']);
  });

  it('offers only the filters the items use, with their counts', () => {
    expect(hub.filters.types).toEqual([
      ['E-books', 2],
      ['Videos', 1],
    ]);
    expect(hub.filters.languages).toEqual(['English', 'French']);
    expect(hub.filters.publishers).toEqual(['Your school', 'Maple']);
  });

  it('sums the learner’s own library in the side card', () => {
    expect(hub.myLibrary.map((m) => [m.title, m.meta])).toEqual([
      ['All Resources', '3 items'],
      ['Assigned Reading', '1 to read'],
      ['Continue Reading', '1 in progress'],
      ['Completed', '1 finished'],
    ]);
  });
});

describe('SHELF_LEVELS', () => {
  it('offers the classes Maple teaches, Primary 4 to Senior 6', () => {
    expect(SHELF_LEVELS).toEqual([
      'Primary 4', 'Primary 5', 'Primary 6', 'Primary 7',
      'Senior 1', 'Senior 2', 'Senior 3', 'Senior 4', 'Senior 5', 'Senior 6',
    ]);
  });
});
