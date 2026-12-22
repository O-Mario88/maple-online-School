/**
 * The learner's Library on a phone, rendered as a new learner sees it: nothing read yet, nothing
 * assigned. Audit defect RT-001 (crash on every phone) is recorded as a known failure until it is fixed;
 * when the fix lands this test starts passing, Jest reports the `failing` test as an error, and it is
 * turned into a normal test. A book on the shelf opens in Maple's reader, never as a bare file.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { libraryHubFrom } from '@/lib/library/hub-from-api';
import type { LibraryItem, LibraryShelf } from '@/lib/library/library';

const mockShelf: LibraryShelf = { saved: 0, bookmarks: 0, notes: 0, recently_viewed: 0, levels: [], finished: [], subjects: [] };
const mockEmptyHub = libraryHubFrom({ items: [], continueReading: [], assigned: [], shelf: mockShelf, apiBase: '' });
let mockHub = mockEmptyHub;
let mockRole = 'student';
const mockPush = jest.fn();
let mockParams: Record<string, string> = {};

const BOOK: LibraryItem = {
  id: 'b1',
  title: 'Our Environment',
  description: '',
  content_type: 'textbook',
  owner_type: 'institution',
  visibility_scope: 'institution',
  publication_status: 'published',
  moderation_status: 'approved',
  rejection_reason: '',
  file_url: '/media/library/our-environment.pdf',
  external_url: '',
  language: 'en',
  is_featured: true,
  created_at: '2026-10-01T09:00:00Z',
  updated_at: '2026-10-01T09:00:00Z',
  published_at: '2026-10-01T09:00:00Z',
  uploaded_by: 3,
  uploader_name: 'Sarah N.',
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
};

jest.mock('@/lib/mock', () => ({ mockData: () => null }));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ data: { id: 1, role: mockRole, full_name: 'Test Learner', memberships: [], children: [] }, isPending: false, error: null }),
}));
jest.mock('@/lib/library/live', () => ({
  ...jest.requireActual('@/lib/library/live'),
  useLiveLibraryHub: () => ({ pending: false, error: null, hub: { ...mockHub, hero: 1 } }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => mockParams,
  router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn(), back: jest.fn() },
}));

// eslint-disable-next-line import/first -- the route must load after the mocks above
import LibraryHubScreen from '@/app/(app)/learn/library';

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <LibraryHubScreen />
    </SafeAreaProvider>,
  );

describe('Library on a phone for a new learner', () => {
  it('shows the library instead of crashing (RT-001)', async () => {
    mockHub = mockEmptyHub;
    await draw();
    expect(screen.getAllByText(/library/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/nothing in progress yet/i)).toBeTruthy();
  });
});

describe('a book on the Library shelf', () => {
  it("opens in Maple's reader, not as a bare file or on a subject page that drops it", async () => {
    mockHub = libraryHubFrom({ items: [BOOK], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await draw();
    await fireEvent.press(screen.getAllByRole('link', { name: /Our Environment/ })[0]);
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/library/[id]', params: { id: 'b1' } });
    expect(open).not.toHaveBeenCalled();
  });

  it("reads a subject link by its name and count, as the tile shows them", async () => {
    mockHub = libraryHubFrom({ items: [BOOK], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(screen.getAllByRole('link', { name: /^Social Studies(, |$)/ }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: /subject resources/ })).toBeNull();
  });
});

describe('an academically approved book', () => {
  it('reads Academically Approved on its card', async () => {
    mockHub = libraryHubFrom({ items: [{ ...BOOK, approved: true }], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(screen.getAllByText('Academically Approved').length).toBeGreaterThan(0);
  });

  it('is not claimed for a book nobody reviewed', async () => {
    mockHub = libraryHubFrom({ items: [BOOK], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(screen.queryByText('Academically Approved')).toBeNull();
  });
});

describe('the Library opened on one kind of resource', () => {
  afterEach(() => {
    mockParams = {};
  });

  it('shows only that kind when the address names it, as the Past Papers side menu does', async () => {
    // No class level, so the shelf's level does not filter them out.
    const book: LibraryItem = { ...BOOK, class_level_name: '' };
    const video: LibraryItem = { ...book, id: 'v1', title: 'The Water Cycle', content_type: 'video', file_url: '/media/library/water.mp4' };
    mockHub = libraryHubFrom({ items: [book, video], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    mockParams = { type: 'E-books' };
    await draw();
    expect(screen.getAllByRole('link', { name: /Our Environment/ }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: /The Water Cycle/ })).toBeNull();
  });

  it('ignores a kind it does not have', async () => {
    mockHub = libraryHubFrom({ items: [BOOK], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    mockParams = { type: 'Spaceships' };
    await draw();
    expect(screen.getAllByRole('link', { name: /Our Environment/ }).length).toBeGreaterThan(0);
  });
});

describe('the Library for a teacher', () => {
  afterEach(() => {
    mockRole = 'student';
  });

  it('is the designed library everyone sees, with the staff tools on their own page', async () => {
    mockRole = 'teacher';
    mockHub = libraryHubFrom({ items: [BOOK], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(screen.getAllByRole('link', { name: /Our Environment/ }).length).toBeGreaterThan(0);
    expect(screen.getByText(/nothing in progress yet/i)).toBeTruthy();
    expect(screen.queryByText('For Teachers')).toBeNull();
  });

  // D-42: the subject pages are a learner's own, so for anyone else a subject tile shows that subject's resources here.
  it("shows a subject's resources on the page instead of opening a learner's subject page", async () => {
    mockRole = 'teacher';
    mockPush.mockClear();
    mockHub = libraryHubFrom({ items: [{ ...BOOK, class_level_name: '' }], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    await fireEvent.press(screen.getAllByRole('link', { name: /^Social Studies(, |$)/ })[0]);
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getByText(/^Results \(1\)$/)).toBeTruthy();
  });
});
