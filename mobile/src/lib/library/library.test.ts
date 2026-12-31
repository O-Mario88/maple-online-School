import { apiAddress, checkNewLink, dueLabel, itemDetail, itemHref, libraryChoices, type LibraryItem, toldApart, typeLabel } from './library';

const base: LibraryItem = {
  id: '6f1c2b1e-0000-4000-8000-000000000001',
  title: 'Photosynthesis notes',
  description: '',
  content_type: 'notes',
  owner_type: 'institution',
  visibility_scope: 'institution',
  publication_status: 'published',
  moderation_status: '',
  rejection_reason: '',
  file_url: null,
  external_url: 'https://example.org/a',
  language: 'en',
  is_featured: false,
  created_at: '2026-10-30T09:00:00Z',
  updated_at: '2026-10-30T09:00:00Z',
  uploaded_by: 3,
  uploader_name: 'Teacher Adongo',
  subject_name: '',
  topic_name: '',
  class_level_name: '',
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
};

describe('itemHref', () => {
  const signed = '/api/v1/library/items/a/file/?exp=1&sig=ab';
  it('opens the file Maple holds by its signed link on the API, else the web address', () => {
    expect(itemHref(base, 'http://api.test')).toBe('https://example.org/a');
    expect(itemHref({ ...base, external_url: '', file_url: signed }, 'http://api.test/')).toBe(`http://api.test${signed}`);
    expect(itemHref({ ...base, file_url: signed }, 'http://api.test')).toBe(`http://api.test${signed}`);
    expect(itemHref({ ...base, external_url: '' }, 'http://api.test')).toBeNull();
  });
});

describe('apiAddress', () => {
  it('puts a path on the API, and leaves a whole address alone', () => {
    expect(apiAddress('/api/v1/site/assets/a.png', 'http://api.test/')).toBe('http://api.test/api/v1/site/assets/a.png');
    expect(apiAddress('http://localhost:8082/assets/a.png', 'http://api.test')).toBe('http://localhost:8082/assets/a.png');
    expect(apiAddress('data:application/pdf;base64,JVBERi0=', 'http://api.test')).toBe('data:application/pdf;base64,JVBERi0=');
  });

  it('opens a file whose link is a whole address as it is', () => {
    expect(itemHref({ ...base, file_url: 'data:application/pdf;base64,JVBERi0=' }, 'http://api.test')).toBe('data:application/pdf;base64,JVBERi0=');
  });
});

describe('itemDetail', () => {
  it('names the type, author and where it is shared', () => {
    expect(itemDetail(base)).toBe('Notes · Teacher Adongo · School library');
    expect(itemDetail({ ...base, content_type: 'mock_exam', visibility_scope: 'global', publication_status: 'under_review' })).toBe(
      'Past paper · Teacher Adongo · Waiting for review',
    );
    expect(itemDetail({ ...base, visibility_scope: 'global', publication_status: 'rejected' })).toBe('Notes · Teacher Adongo · Not approved');
  });
});

describe('dueLabel', () => {
  const now = new Date(2026, 10, 2, 12, 0); // Monday 2 Nov 2026, noon
  it('says how soon reading is due', () => {
    expect(dueLabel(null, now)).toBeNull();
    expect(dueLabel(new Date(2026, 10, 2, 18, 0).toISOString(), now)).toBe('Due today');
    expect(dueLabel(new Date(2026, 10, 3, 9, 0).toISOString(), now)).toBe('Due tomorrow');
    expect(dueLabel(new Date(2026, 10, 6, 9, 0).toISOString(), now)).toBe('Due in 4 days');
    expect(dueLabel(new Date(2026, 10, 1, 9, 0).toISOString(), now)).toBe('Overdue');
  });
});

describe('checkNewLink', () => {
  it('needs a title and a web address', () => {
    expect(checkNewLink(' ', 'https://example.org')).toMatch(/title/);
    expect(checkNewLink('Notes', 'javascript:alert(1)')).toMatch(/http/);
    expect(checkNewLink('Notes', 'https://example.org/notes')).toBeNull();
  });
});

describe('libraryChoices', () => {
  it('offers the libraries of schools where the person is active staff', () => {
    const memberships = [
      { institution_id: 9, institution_name: 'Hill School', role: 'subject_teacher', status: 'active' },
      { institution_id: 10, institution_name: 'Old School', role: 'subject_teacher', status: 'suspended' },
      { institution_id: 11, institution_name: 'Kid School', role: 'student', status: 'active' },
    ];
    expect(libraryChoices(memberships)).toEqual([{ id: 9, name: 'Hill School' }]);
  });
});

describe('typeLabel', () => {
  it('names each kind of item, and calls anything else a resource', () => {
    expect(typeLabel('mock_exam')).toBe('Past paper');
    expect(typeLabel('video')).toBe('Video');
    expect(typeLabel('hologram')).toBe('Resource');
  });
});

describe('toldApart', () => {
  it('adds the day only where two items are called the same', () => {
    const item = (id: string, title: string) => ({ id, title, created_at: '2026-12-30T09:00:00+03:00' });
    const all = [item('1', 'Worksheet'), item('2', 'Worksheet'), item('3', 'Reader')];
    expect(all.map((i) => toldApart(i, all))).toEqual(['Worksheet · 30 Dec 2026', 'Worksheet · 30 Dec 2026', 'Reader']);
  });
});
