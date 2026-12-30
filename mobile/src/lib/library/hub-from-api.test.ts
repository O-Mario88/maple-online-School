import { iconArt } from '@/components/picture';

import { libraryHubFrom, SHELF_LEVELS, shelfLevel } from './hub-from-api';
import type { AssignedReading, ContinueItem, LibraryItem, LibraryShelf } from './library';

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
  stage_reviews: [], views: 0, views_this_month: 0, likes: 0, comments: 0, rating: null, saved: false,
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
    item('b', { published_at: '2026-10-20T09:00:00Z', views: 7645, likes: 688, comments: 53, rating: 4.9 }),
    item('c', { owner_type: 'platform_admin', subject_name: '', language: 'fr', class_level_name: '' }),
  ];
  const shelf: LibraryShelf = {
    saved: 24,
    bookmarks: 18,
    notes: 36,
    recently_viewed: 8,
    levels: [],
    finished: [{ item: 'c', finished_at: '2026-10-20T09:00:00Z' }],
    subjects: [
      { name: 'Information and Communication Technology', brought_forward: 986, position: 0 },
      { name: 'Mathematics', brought_forward: 1341, position: 1 },
    ],
  };
  const hub = libraryHubFrom({ items, continueReading: [progress('b', '40.00')], assigned: [assigned('c', true), assigned('a', false)], shelf, apiBase: 'http://api' });

  it('turns each item into a book that opens its link, with its views, likes, comments and rating', () => {
    const b = hub.books.find((x) => x.id === 'b');
    expect(b).toMatchObject({ title: 'Item b', subject: 'Mathematics', level: 'Primary 6', type: 'E-books', language: 'English', uploader: 'Sarah N.', cover: null, source: { href: 'https://example.org/b' } });
    expect(b).toMatchObject({ views: 7645, likes: 688, comments: 53, rating: 4.9 });
    expect(hub.books.find((x) => x.id === 'a')).toMatchObject({ type: 'Videos', views: 0, rating: 0 });
  });

  it('marks an academically approved item, and only that one', () => {
    const one = libraryHubFrom({ items: [item('d', { approved: true }), item('e')], continueReading: [], assigned: [], shelf, apiBase: 'http://api' });
    expect(one.books.find((x) => x.id === 'd')?.approved).toBe(true);
    expect(one.books.find((x) => x.id === 'e')?.approved).toBe(false);
  });

  it('resolves uploaded thumbnails onto books and continue/completed side-panel items', () => {
    const withThumb = item('t1', { cover: '/api/v1/site/assets/library/p6-math.png' });
    const one = libraryHubFrom({
      items: [withThumb],
      continueReading: [progress('t1', '35.00')],
      assigned: [],
      shelf: { ...shelf, finished: [{ item: 't1', finished_at: '2026-10-20T09:00:00Z' }] },
      apiBase: 'https://api.maple.test',
    });
    const expected = { uri: 'https://api.maple.test/api/v1/site/assets/library/p6-math.png' };
    expect(one.books[0]?.cover).toEqual(expected);
    expect(one.continue[0]?.thumb).toEqual(expected);
    expect(one.completed[0]?.thumb).toEqual(expected);
  });

  it('files an item without a subject under General and names Maple as the publisher of its own items', () => {
    const c = hub.books.find((x) => x.id === 'c');
    expect(c).toMatchObject({ subject: 'General', tag: 'General', publisher: 'Maple', language: 'French', level: '' });
    expect(hub.books.find((x) => x.id === 'b')?.publisher).toBe('Your school');
  });

  it("lists the catalogue's subjects in its order with their resources from before, then the rest", () => {
    expect(hub.subjects.map((s) => [s.name, s.count])).toEqual([
      ['ICT', '986 resources'],
      ['Mathematics', '1,342 resources'],
      ['Science', '1 resource'],
      ['General', '1 resource'],
    ]);
    expect(hub.subjects.map((s) => s.icon)).toEqual([iconArt('screen', 'blue'), iconArt('calculator', 'blue'), iconArt('flask', 'teal'), iconArt('book', 'blue')]);
  });

  it("draws each subject's tile as the design does: sciences in teal flasks, humanities in amber globes", () => {
    const tiles = libraryHubFrom({
      items: ['English', 'Biology', 'Geography', 'History', 'Religious Education'].map((s) => item(s, { subject_name: s })),
      continueReading: [],
      assigned: [],
      shelf: { ...shelf, subjects: [] },
      apiBase: 'http://api',
    }).subjects;
    expect(Object.fromEntries(tiles.map((s) => [s.name, s.icon]))).toEqual({
      English: iconArt('book', 'green'),
      Biology: iconArt('flask', 'teal'),
      Geography: iconArt('globe', 'amber'),
      History: iconArt('globe', 'amber'),
      'Religious Education': iconArt('heart', 'slate'),
    });
  });

  it('names a subject as the library does, so its tile finds its books', () => {
    const one = libraryHubFrom({ items: [item('i', { subject_name: 'Information and Communication Technology' })], continueReading: [], assigned: [], shelf, apiBase: 'http://api' });
    expect(one.books[0]).toMatchObject({ subject: 'ICT', tag: 'ICT' });
  });

  it("recommends items at the learner's own level first, then featured ones", () => {
    const mine = item('m', { class_level_name: 'S3' });
    const one = libraryHubFrom({ items: [...items, mine], continueReading: [], assigned: [], shelf: { ...shelf, levels: ['S3'] }, apiBase: 'http://api' });
    expect(one.recommended.slice(0, 2)).toEqual(['m', 'a']);
    expect(hub.recommended[0]).toBe('a');
  });

  it('lists the newest as new arrivals', () => {
    expect(hub.newArrivals.slice(0, 2)).toEqual(['b', 'c']);
  });

  it("shelves reading the learner's teachers set as teacher picks", () => {
    expect(hub.teacherPicks).toEqual(['c', 'a']);
  });

  it("ranks this month's most viewed as popular, leaving out what nobody opened this month", () => {
    const one = libraryHubFrom({
      items: [item('p', { views_this_month: 40 }), item('q', { views_this_month: 900 }), item('r')],
      continueReading: [],
      assigned: [],
      shelf,
      apiBase: 'http://api',
    });
    expect(one.popular).toEqual(['q', 'p']);
    expect(hub.popular).toEqual([]);
  });

  it('says how each book opens and how long a video runs, for the card’s format line', () => {
    const held = libraryHubFrom({ items: [item('p', { file_url: '/media/p.pdf', external_url: '' }), item('v', { content_type: 'video', duration_seconds: 725 }), item('l')], continueReading: [], assigned: [], shelf, apiBase: 'http://api' });
    expect(held.books.map((b) => [b.id, b.format, b.minutes])).toEqual([
      ['p', 'PDF', undefined],
      ['v', 'Video', 12],
      ['l', 'Web link', undefined],
    ]);
  });

  it('dates each book for Newest and marks the ones in My Books', () => {
    const saved = libraryHubFrom({ items: [item('s', { saved: true })], continueReading: [], assigned: [], shelf, apiBase: 'http://api' });
    expect(saved.books[0].saved).toBe(true);
    expect(hub.books.find((x) => x.id === 'b')?.added).toBe(Date.parse('2026-10-20T09:00:00Z'));
  });

  it("names the learner's own classes, so the class choices stay in their part of school", () => {
    const mine = libraryHubFrom({ items, continueReading: [], assigned: [], shelf: { ...shelf, levels: ['S3'] }, apiBase: 'http://api' });
    expect(mine.ownLevels).toEqual(['Senior 3']);
    expect(hub.ownLevels).toEqual([]);
  });

  it('keeps the page a book was left on, for Continue reading', () => {
    const at = libraryHubFrom({ items, continueReading: [{ ...progress('b', '65.00'), last_position: 65 }], assigned: [], shelf, apiBase: 'http://api' });
    expect(at.continue[0]).toMatchObject({ id: 'b', progress: 0.65, position: 65 });
  });

  it('continues unfinished reading at its progress, three at most, and lists finished reading with its date', () => {
    expect(hub.continue).toEqual([{ id: 'b', progress: 0.4, thumb: null, position: 0 }]);
    expect(hub.completed).toEqual([{ id: 'c', on: 'Oct 20, 2026', thumb: null }]);
    const many = libraryHubFrom({ items: [...items, item('d')], continueReading: ['a', 'b', 'c', 'd'].map((id) => progress(id, '10.00')), assigned: [], shelf, apiBase: 'http://api' });
    expect(many.continue).toHaveLength(3);
  });

  it('lists the first three finished books the shelf gives, newest first, as Continue Reading lists three', () => {
    const finished = ['a', 'b', 'c', 'd'].map((id, i) => ({ item: id, finished_at: `2026-11-0${4 - i}T09:00:00Z` }));
    const many = libraryHubFrom({ items: [...items, item('d')], continueReading: [], assigned: [], shelf: { ...shelf, finished }, apiBase: 'http://api' });
    expect(many.completed.map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });

  it('offers only the filters the items use, with their counts', () => {
    expect(hub.filters.types).toEqual([
      ['E-books', 2],
      ['Videos', 1],
    ]);
    expect(hub.filters.languages).toEqual(['English', 'French']);
    expect(hub.filters.publishers).toEqual(['Your school', 'Maple']);
  });

  it("sums the learner's own books, bookmarks, notes and recent reading in the side card", () => {
    expect(hub.myLibrary.map((m) => [m.title, m.meta])).toEqual([
      ['My Books', '24 books saved'],
      ['Bookmarks', '18 bookmarks'],
      ['Notes & Highlights', '36 notes'],
      ['Recently Viewed', '8 items'],
    ]);
    expect(hub.myLibrary.map((m) => m.icon)).toEqual([iconArt('library', 'blue'), iconArt('bookmarkOn', 'amber'), iconArt('notes', 'green'), iconArt('clock', 'slate')]);
    const one = libraryHubFrom({ items, continueReading: [], assigned: [], shelf: { ...shelf, saved: 1, bookmarks: 1, notes: 1, recently_viewed: 1 }, apiBase: 'http://api' });
    expect(one.myLibrary.map((m) => m.meta)).toEqual(['1 book saved', '1 bookmark', '1 note', '1 item']);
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
