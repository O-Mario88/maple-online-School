import type { components } from '@/lib/api/schema';
import type { LibraryItem } from '@/lib/library/library';

import { lastOpenedLabel, liveBookFrom } from './live-book';

type Progress = components['schemas']['LibraryProgress'];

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
  external_url: `https://books.example.org/${id}.pdf`,
  language: 'en',
  is_featured: false,
  created_at: '2026-10-01T09:00:00Z',
  updated_at: '2026-10-01T09:00:00Z',
  published_at: '2026-10-01T09:00:00Z',
  uploaded_by: 3,
  uploader_name: 'Mrs. Harriet Akello',
  subject_name: 'Social Studies',
  topic_name: '',
  class_level_name: 'S2',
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

const progress = (over: Partial<Progress> = {}): Progress => ({
  view_count: 3,
  active_time_seconds: 1800,
  completion_percentage: '67.86',
  last_position: 12,
  is_completed: false,
  status: 'in_progress',
  last_accessed: '2026-12-02T08:00:00Z',
  completion_basis: '',
  pages_read: 0,
  pages: 0,
  ...over,
});

const bases = { apiBase: 'http://api.test' };

describe('a library item as the reader draws it', () => {
  test('the head: title, subject and level, format, who uploaded it, its cover and the learner’s progress', () => {
    const book = liveBookFrom({ item: item('env', { title: 'Our Environment', description: 'Explains the environment.', cover: '/api/v1/site/assets/library/env.png' }), progress: progress(), library: [], ...bases });
    expect(book).toMatchObject({
      id: 'env',
      title: 'Our Environment',
      sub: 'Social Studies  •  Senior 2',
      subject: 'Social Studies',
      format: 'Textbook',
      uploader: 'Mrs. Harriet Akello',
      about: 'Explains the environment.',
      cover: { uri: 'http://api.test/api/v1/site/assets/library/env.png' },
      icon: 'book',
      percent: 68,
      completed: false,
      lastOpened: '2026-12-02T08:00:00Z',
      lastPosition: 12,
    });
  });

  test('a cover at a whole address (a design build’s sample picture) is drawn from there', () => {
    const book = liveBookFrom({ item: item('env', { cover: 'http://localhost:8082/assets/env.png' }), progress: progress(), library: [], ...bases });
    expect(book.cover).toEqual({ uri: 'http://localhost:8082/assets/env.png' });
  });

  test('an item without a cover, subject or level draws its kind’s icon and only what it has', () => {
    const book = liveBookFrom({ item: item('v', { content_type: 'video', subject_name: '', class_level_name: '' }), progress: progress({ status: 'not_started', completion_percentage: '0.00', last_accessed: null }), library: [], ...bases });
    expect(book.cover).toBeNull();
    expect(book.icon).toBe('video');
    expect(book.sub).toBe('');
    expect(book.subject).toBe('');
    expect(book.format).toBe('Video');
    expect(book.percent).toBe(0);
    expect(book.lastOpened).toBeNull();
  });

  test('a finished item is complete at 100%', () => {
    const book = liveBookFrom({ item: item('a'), progress: progress({ is_completed: true, completion_percentage: '96.00', status: 'completed' }), library: [], ...bases });
    expect(book.completed).toBe(true);
    expect(book.percent).toBe(100);
  });

  test('it opens its link, or its uploaded file, and says where', () => {
    const link = liveBookFrom({ item: item('a'), progress: progress(), library: [], ...bases });
    expect(link.href).toBe('https://books.example.org/a.pdf');
    expect(link.opensAt).toBe('Opens on books.example.org');
    expect(link.open).toBe('Open Textbook');
    const file = liveBookFrom({ item: item('f', { file_url: '/api/v1/library/items/f/file/?exp=1&sig=ab' }), progress: progress(), library: [], ...bases });
    expect(file.href).toBe('http://api.test/api/v1/library/items/f/file/?exp=1&sig=ab');
    expect(file.file).toBe('http://api.test/api/v1/library/items/f/file/?exp=1&sig=ab');
    expect(link.file).toBeNull();
    expect(file.opensAt).toBe('Opens the uploaded file');
    const video = liveBookFrom({ item: item('v', { content_type: 'video' }), progress: progress(), library: [], ...bases });
    expect(video.open).toBe('Play Video');
    const none = liveBookFrom({ item: item('n', { external_url: '' }), progress: progress(), library: [], ...bases });
    expect(none.href).toBeNull();
    expect(none.opensAt).toBeNull();
  });

  test('related resources: other items in the same subject, a few at most', () => {
    const library = [item('env'), item('maps', { title: 'Maps', content_type: 'notes', class_level_name: 'P6' }), item('alg', { subject_name: 'Mathematics' }), item('c1'), item('c2'), item('c3'), item('c4')];
    const book = liveBookFrom({ item: item('env'), progress: progress(), library, ...bases });
    expect(book.related.map((r) => r.id)).toEqual(['maps', 'c1', 'c2', 'c3']);
    expect(book.related[0]).toEqual({ id: 'maps', title: 'Maps', meta: 'Notes  •  Primary 6', icon: 'notes' });
  });

  test('related resources: those the curriculum review places beside it come first, in their order', () => {
    const library = [item('env'), item('c1'), item('c2')];
    const curriculum = [item('far', { title: 'Shares two outcomes', subject_name: 'Geography' }), item('near')];
    const book = liveBookFrom({ item: item('env'), progress: progress(), library, related: curriculum, ...bases });
    expect(book.related.map((r) => r.id)).toEqual(['far', 'near']);
    const none = liveBookFrom({ item: item('env'), progress: progress(), library, related: [], ...bases });
    expect(none.related.map((r) => r.id)).toEqual(['c1', 'c2']);
  });

  test('an item on no subject has no related resources', () => {
    const library = [item('a', { subject_name: '' }), item('b', { subject_name: '' })];
    expect(liveBookFrom({ item: library[0], progress: progress(), library, ...bases }).related).toEqual([]);
  });
});

describe('when the learner last opened it', () => {
  const now = new Date('2026-12-03T10:00:00');
  test('never, today, yesterday or on a day', () => {
    expect(lastOpenedLabel(null, now)).toBe('Not opened yet');
    expect(lastOpenedLabel(new Date('2026-12-03T07:30:00').toISOString(), now)).toBe('Last opened today');
    expect(lastOpenedLabel(new Date('2026-12-02T21:00:00').toISOString(), now)).toBe('Last opened yesterday');
    expect(lastOpenedLabel(new Date('2026-11-28T12:00:00').toISOString(), now)).toBe('Last opened 28 Nov 2026');
  });
});
