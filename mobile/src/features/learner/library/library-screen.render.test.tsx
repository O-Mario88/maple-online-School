/**
 * The learner's Library, rebuilt to Edwin's audit (23 Dec 2026): Continue reading first, one toolbar of selects,
 * cards that read the same way every time, and class choices kept to the learner's part of school. A book on the
 * shelf opens in Maple's reader, never as a bare file.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';
import { contrast } from '@/lib/design-system/color';
import { libraryHubFrom } from '@/lib/library/hub-from-api';
import type { LibraryItem, LibraryShelf } from '@/lib/library/library';

import { labelsMissingTheirWords } from '../../../../test/label-in-name';

import { ResourceCard } from './explore/ResourceCard';

const mockShelf: LibraryShelf = { saved: 0, bookmarks: 0, notes: 0, recently_viewed: 0, levels: [], finished: [], subjects: [] };
const mockEmptyHub = libraryHubFrom({ items: [], continueReading: [], assigned: [], shelf: mockShelf, apiBase: '' });
let mockHub = mockEmptyHub;
let mockRole = 'student';
const mockPush = jest.fn();
const mockSave = jest.fn();
let mockParams: Record<string, string> = {};
let mockStudy: unknown = undefined;
let mockWeak: unknown = undefined;
const mockOpened = jest.fn();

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
  useLiveLibraryHub: () => ({ pending: false, error: null, hub: mockHub }),
}));
// Jest lays nothing out, so the shared anchored menu is stood in for by one that lists its picks once pressed.
jest.mock('@/features/command/users-growth/PickMenu', () => {
  const { useState } = jest.requireActual<typeof import('react')>('react');
  const { Pressable, Text, View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    PickMenu: ({ label, picks, onPick, children }: { label: string; picks: { key: string; label: string }[]; onPick: (k: string) => void; children: React.ReactNode }) => {
      const [open, setOpen] = useState(false);
      return (
        <View>
          <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen(true)}>
            {children}
          </Pressable>
          {open
            ? picks.map((p) => (
                <Pressable key={p.key} accessibilityRole="button" accessibilityLabel={p.label} onPress={() => (setOpen(false), onPick(p.key))}>
                  <Text>{p.label}</Text>
                </Pressable>
              ))
            : null}
        </View>
      );
    },
  };
});
jest.mock('@/lib/learner-plan/queries', () => ({
  useStudyPlan: () => ({ data: mockStudy }),
  useStudyOpened: () => mockOpened,
}));
jest.mock('@/lib/ops/queries', () => ({
  useStudyNext: () => ({ data: mockWeak }),
}));
jest.mock('@/lib/classes-hub/queries', () => ({
  useMyCurriculum: () => ({ data: { name: 'Uganda CBC', grade: 'S3' } }),
}));
jest.mock('@/lib/library/queries', () => ({
  ...jest.requireActual('@/lib/library/queries'),
  useSaveBook: () => ({ mutate: (...a: unknown[]) => mockSave(...a) }),
  useCollections: () => ({ data: undefined }),
  useCollectionActions: () => ({}),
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

  it('reads as one link naming the book, its subject and class', async () => {
    mockHub = libraryHubFrom({ items: [BOOK], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(screen.getAllByRole('link', { name: /^Our Environment\s*Social Studies · S2/ }).length).toBeGreaterThan(0);
  });

  it('saves the book to My Books from its card', async () => {
    mockHub = libraryHubFrom({ items: [BOOK], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    mockSave.mockClear();
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Save Our Environment to My Books' }));
    expect(mockSave).toHaveBeenCalledWith({ id: 'b1', saved: true });
  });
});

describe('an academically approved book', () => {
  it('carries a small Approved mark that explains itself to a screen reader, beside books nobody reviewed', async () => {
    const unreviewed: LibraryItem = { ...BOOK, id: 'u1', title: 'Unreviewed' };
    mockHub = libraryHubFrom({ items: [{ ...BOOK, approved: true }, unreviewed], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(screen.getAllByText('Approved').length).toBe(1);
    expect(screen.getAllByLabelText(/^Academically approved/).length).toBe(1);
  });

  // A mark on every card tells the learner nothing (Edwin's review, 30 Dec 2026): when every book is approved, one note
  // says so instead.
  it('says once that every book is approved when all of them are, instead of marking each card', async () => {
    const other: LibraryItem = { ...BOOK, id: 'b2', title: 'Map Reading', approved: true };
    mockHub = libraryHubFrom({ items: [{ ...BOOK, approved: true }, other], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(screen.queryByText('Approved')).toBeNull();
    expect(screen.getByText('All approved')).toBeTruthy();
    expect(screen.getByLabelText('Every book here is academically approved: a reviewer checked it against the curriculum')).toBeTruthy();
  });

  it('is not claimed for a book nobody reviewed', async () => {
    mockHub = libraryHubFrom({ items: [BOOK], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(screen.queryByText('Approved')).toBeNull();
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

  // D-42: the subject pages are a learner's own, so choosing a subject here shows its resources on this page.
  it("narrows the books to a subject chosen in the subject list, without leaving the page", async () => {
    mockRole = 'teacher';
    mockPush.mockClear();
    const maths: LibraryItem = { ...BOOK, id: 'm1', title: 'Basic Algebra', subject_name: 'Mathematics', class_level_name: '' };
    mockHub = libraryHubFrom({ items: [{ ...BOOK, class_level_name: '' }, maths], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(screen.getByText('1–2 of 2 books')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Subjects and filters' }));
    await fireEvent.press(screen.getByRole('button', { name: /^Social Studies(\s|$)/ }));
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getByText('1–1 of 1 book')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^Basic Algebra/ })).toBeNull();
  });
});

describe('the Library for a Senior 3 learner', () => {
  const s3Shelf: LibraryShelf = { ...mockShelf, levels: ['S3'] };

  // The Accounting page's heading is every page's standard (Edwin, 23 Dec): a plain title with a line under it.
  it('heads the page as Accounting does, naming their curriculum and class, and offers only lower secondary classes', async () => {
    mockHub = libraryHubFrom({ items: [{ ...BOOK, class_level_name: 'S3' }], continueReading: [], assigned: [], shelf: s3Shelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(screen.getByRole('header', { name: 'Digital Library' })).toBeTruthy();
    expect(screen.getByText('Find your next read, Test. Books for Uganda CBC, Senior 3.')).toBeTruthy();
    expect(screen.queryByText(/DIGITAL LIBRARY {2}\//)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Subjects and filters' }));
    await fireEvent.press(screen.getByRole('button', { name: 'More filters' }));
    expect(screen.getByRole('button', { name: 'Senior 3' })).toHaveProp('accessibilityState', expect.objectContaining({ selected: true }));
    expect(screen.getByRole('button', { name: 'Senior 4' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Primary 7' })).toBeNull();
  });

  it('puts what they started first, with the page they left it on', async () => {
    const started = { item: 'b1', title: 'Our Environment', content_type: 'textbook', external_url: '', file_url: null, completion_percentage: '65.00', last_position: 65 };
    mockHub = libraryHubFrom({ items: [{ ...BOOK, class_level_name: 'S3' }], continueReading: [started], assigned: [], shelf: s3Shelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(screen.getByRole('link', { name: /^Our Environment\s*Page 65 · 65% read$/ })).toBeTruthy();
  });

  // axe's label-content-name-mismatch on the real build (30 Dec 2026): a label that leaves out what a control shows.
  it('reads each book, book in progress and shelf by the words it shows', async () => {
    const started = { item: 'b1', title: 'Our Environment', content_type: 'textbook', external_url: '', file_url: null, completion_percentage: '65.00', last_position: 65 };
    const other: LibraryItem = { ...BOOK, id: 'b2', title: 'Map Reading', subject_name: 'Geography', class_level_name: 'S3' };
    mockHub = libraryHubFrom({ items: [{ ...BOOK, class_level_name: 'S3' }, other], continueReading: [started], assigned: [], shelf: s3Shelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(labelsMissingTheirWords()).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: 'Subjects and filters' }));
    expect(labelsMissingTheirWords()).toEqual([]);
  });

  it("prints a cover's Most read ribbon in white that reaches 4.5:1 on its colour", async () => {
    const [book] = libraryHubFrom({ items: [BOOK], continueReading: [], assigned: [], shelf: mockShelf, apiBase: '' }).books;
    await render(<ResourceCard b={book} width={300} ribbon="Most read" onOpen={jest.fn()} />);
    const word = screen.getByText('Most read');
    let box = word.parent;
    while (box && !StyleSheet.flatten(box.props.style)?.backgroundColor) box = box.parent;
    const ground = StyleSheet.flatten(box?.props.style)?.backgroundColor;
    expect(contrast(String(StyleSheet.flatten(word.props.style).color), String(ground))).toBeGreaterThanOrEqual(4.5);
  });

  it('clears a search with its chip and shows every book again', async () => {
    const other: LibraryItem = { ...BOOK, id: 'b2', title: 'Map Reading', subject_name: 'Geography', class_level_name: 'S3' };
    mockHub = libraryHubFrom({ items: [{ ...BOOK, class_level_name: 'S3' }, other], continueReading: [], assigned: [], shelf: s3Shelf, apiBase: 'https://api.maple.test' });
    await draw();
    await fireEvent.changeText(screen.getByLabelText('Search the library'), 'map');
    expect(screen.getByText('1–1 of 1 book')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove the filter “map”' }));
    expect(screen.getByText('1–2 of 2 books')).toBeTruthy();
  });
});

// Edwin (25 Dec 2026): on a laptop or tablet the subjects and filters sit in a column at the left of the books, not in
// a pop-up, as in the bookshop layout he chose.
describe('the Library filters', () => {
  const drawAt = (contentWidth: number) =>
    render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: contentWidth, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth }}>
          <LibraryHubScreen />
        </ShellContext.Provider>
      </SafeAreaProvider>,
    );
  beforeEach(() => {
    mockRole = 'student';
    mockParams = {};
    const video: LibraryItem = { ...BOOK, id: 'v1', title: 'Rivers', content_type: 'video', language: 'lg' };
    mockHub = libraryHubFrom({ items: [BOOK, video], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
  });

  it.each([1400, 820])('sit in a column beside the books on a page %i wide', async (width) => {
    await drawAt(width);
    expect(screen.getByRole('header', { name: 'Subjects' })).toBeTruthy();
    // Class and formats wait behind More filters, so the column stays short (Edwin's review, 30 Dec 2026).
    expect(screen.queryByText('Resource type')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'More filters' }));
    expect(screen.getByRole('button', { name: 'More filters' })).toHaveProp('accessibilityState', expect.objectContaining({ expanded: true }));
    expect(screen.getByText('Resource type')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Subjects and filters' })).toBeNull();
    await fireEvent.press(screen.getByRole('checkbox', { name: /^Videos/ }));
    expect(screen.getByRole('button', { name: 'Remove the filter Videos' })).toBeTruthy();
  });

  it('open from Subjects and filters on a phone', async () => {
    await draw();
    expect(screen.queryByText('Resource type')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Subjects and filters' }));
    await fireEvent.press(screen.getByRole('button', { name: 'More filters' }));
    expect(screen.getByText('Resource type')).toBeTruthy();
  });
});

// Edwin's audit, P2: recommendations that say why, what to do and how the learner will know they have improved.
describe('the Library recommendations', () => {
  beforeEach(() => {
    mockRole = 'student';
  });
  afterEach(() => {
    mockStudy = undefined;
    mockWeak = undefined;
  });
  const task = {
    id: 'rec-12',
    recommendations: [12],
    subject: 'Social Studies',
    skill: 'Reading a map',
    goal: 'Read a map key',
    criterion: 'Name four map symbols correctly',
    purpose: 'remediation',
    required: true,
    resource: { kind: 'library_item', title: 'Our Environment', content_item: 'b1', link: '/learn/library/b1/read?page=12' },
    steps: ['Read pages 12 to 15', 'Draw the key for your village'],
    effort_minutes: 20,
    due_on: '',
    fallback: '',
    state: 'assigned',
    why: 'Your last test showed map symbols need practice.',
    teachers: [{ id: 3, name: 'Ms. Achieng', note: '' }],
  };

  it('shows none when there is nothing to recommend', async () => {
    mockHub = libraryHubFrom({ items: [BOOK], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(screen.queryByText('Recommended for you')).toBeNull();
  });

  it('says who set a task, why, what to do and how the learner will know, and Start opens it there', async () => {
    mockHub = libraryHubFrom({ items: [BOOK], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    mockStudy = { next_action: task, alternatives: [], week: [task], deferred: [], conflicts: [], ranking: 'rules-fallback', rule_version: 'x', weekly_minutes: 20, not_assessed: [] };
    mockWeak = [{ topic: 'Weather', subject: 'Geography', items: [{ id: 'g9', title: 'Weather Around Us', type: 'textbook' }] }];
    mockPush.mockClear();
    await draw();
    expect(screen.getByRole('heading', { name: 'Recommended for you' })).toBeTruthy();
    expect(screen.getByText('Recommended by Ms. Achieng')).toBeTruthy();
    expect(screen.getByText('Your last test showed map symbols need practice.')).toBeTruthy();
    // A slim card: what to do opens on press, so the books are not pushed below the fold (Edwin's review, 30 Dec 2026).
    expect(screen.queryByText('Read pages 12 to 15')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'What to do for Our Environment' }));
    expect(screen.getByRole('button', { name: 'What to do for Our Environment' })).toHaveProp('accessibilityState', expect.objectContaining({ expanded: true }));
    expect(screen.getByText('Read pages 12 to 15')).toBeTruthy();
    expect(screen.getByText('Name four map symbols correctly')).toBeTruthy();
    expect(screen.getByText('About 20 min')).toBeTruthy();
    expect(screen.getByText('Practise a weak topic')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Start Our Environment' }));
    expect(mockPush).toHaveBeenCalledWith('/learn/library/b1/read?page=12');
    expect(mockOpened).toHaveBeenCalledWith('rec-12');
  });

  it('saves a recommended book for later', async () => {
    mockHub = libraryHubFrom({ items: [BOOK], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    mockStudy = { next_action: task, alternatives: [], week: [], deferred: [], conflicts: [], ranking: 'rules-fallback', rule_version: 'x', weekly_minutes: 20, not_assessed: [] };
    mockSave.mockClear();
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Save Our Environment for later' }));
    expect(mockSave).toHaveBeenCalledWith({ id: 'b1', saved: true });
  });
});

// Edwin's audit, P2 (section 9): Prepare for your examinations, and Review and remember.
describe('the Library exam and review shelves', () => {
  const paper = (id: string, title: string, level: string) => ({ ...BOOK, id, title, content_type: 'past_paper', class_level_name: level });

  it('lists practice papers for the learner’s own class under Past papers for your class, with a link to every past paper', async () => {
    mockRole = 'student';
    mockHub = libraryHubFrom({
      items: [BOOK, paper('p1', 'S2 Social Studies Paper 2024', 'S2'), paper('p2', 'S4 Physics Paper 2024', 'S4')],
      continueReading: [],
      assigned: [],
      shelf: { ...mockShelf, levels: ['S2'] },
      apiBase: 'https://api.maple.test',
    });
    mockPush.mockClear();
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Subjects and filters' }));
    await fireEvent.press(screen.getByRole('button', { name: /^Past papers for your class/ }));
    expect(screen.getAllByText('S2 Social Studies Paper 2024').length).toBeGreaterThan(0);
    expect(screen.queryByText('S4 Physics Paper 2024')).toBeNull();
    expect(screen.queryByText('Our Environment')).toBeNull();
    await fireEvent.press(screen.getByRole('link', { name: 'All past papers' }));
    expect(mockPush).toHaveBeenCalledWith('/learn/past-papers');
  });

  it.each(['admin', 'teacher', 'parent'])('leaves out All past papers for a %s, whose account cannot open the past papers page', async (role) => {
    mockRole = role;
    mockHub = libraryHubFrom({ items: [BOOK], continueReading: [], assigned: [], shelf: mockShelf, apiBase: '' });
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Subjects and filters' }));
    expect(screen.queryByRole('link', { name: 'All past papers' })).toBeNull();
  });

  it('lists the books the learner finished under Read again, and neither shelf when there is nothing for it', async () => {
    const hub = libraryHubFrom({ items: [BOOK], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    mockHub = hub;
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Subjects and filters' }));
    expect(screen.queryByRole('button', { name: /^Read again/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Past papers for your class/ })).toBeNull();
    mockHub = { ...hub, completed: [{ id: 'b1', on: '2 Dec 2026', thumb: null }] };
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Subjects and filters' }));
    await fireEvent.press(screen.getByRole('button', { name: /^Read again/ }));
    expect(screen.getByRole('button', { name: 'Remove the filter Read again' })).toBeTruthy();
  });
});

// Edwin, 25 Dec 2026: the library in the layout of the bookshop picture he chose, without prices, and a click opens the
// book or the notes reader at once.
describe('the Library catalogue', () => {
  const newer: LibraryItem = { ...BOOK, id: 'b2', title: 'Map Reading', subject_name: 'Geography', class_level_name: '', published_at: '2026-12-01T09:00:00Z', created_at: '2026-12-01T09:00:00Z' };
  const both = () => libraryHubFrom({ items: [{ ...BOOK, class_level_name: '' }, newer], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
  // Each card's open button ends with its book's title; the books in Continue reading have none.
  const order = () => screen.getAllByRole('button', { name: /\s(Our Environment|Map Reading)$/ }).map((b) => String(b.props.accessibilityLabel).replace(/^.*\s(Our Environment|Map Reading)$/, '$1'));
  beforeEach(() => {
    mockRole = 'student';
    mockParams = {};
    mockPush.mockClear();
  });

  it('opens on For You, and New Releases puts the newest first', async () => {
    mockHub = both();
    await draw();
    expect(screen.getByRole('tab', { name: 'For You' })).toHaveProp('accessibilityState', expect.objectContaining({ selected: true }));
    expect(order()).toEqual(['Our Environment', 'Map Reading']);
    await fireEvent.press(screen.getByRole('tab', { name: 'New Releases' }));
    expect(order()).toEqual(['Map Reading', 'Our Environment']);
    expect(screen.getByRole('tab', { name: 'Most Read' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Top Rated' })).toBeTruthy();
  });

  it('shows the books as a grid or as a list with more about each', async () => {
    mockHub = both();
    await draw();
    expect(screen.getByRole('button', { name: 'Show as a grid' })).toHaveProp('accessibilityState', expect.objectContaining({ selected: true }));
    expect(screen.queryByText('Sarah N.')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Show as a list' }));
    expect(screen.getByRole('button', { name: 'Show as a list' })).toHaveProp('accessibilityState', expect.objectContaining({ selected: true }));
    expect(screen.getAllByText('Sarah N.').length).toBe(2);
  });

  it('names no price and has no cart: the open button opens the reader at once', async () => {
    mockHub = both();
    await draw();
    expect(screen.queryByText(/UGX|USh|\$|cart/i)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Read Our Environment' }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/library/[id]', params: { id: 'b1' } });
  });

  it('opens notes in the reader from Read notes', async () => {
    const notes: LibraryItem = { ...BOOK, id: 'n1', title: 'Cell notes', content_type: 'notes', class_level_name: '' };
    mockHub = libraryHubFrom({ items: [notes], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Read notes Cell notes' }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/library/[id]', params: { id: 'n1' } });
  });

  // Books in Continue reading sit above, so For You does not show them a second time (Edwin's review, 30 Dec 2026).
  it('leaves the books in Continue reading out of For You, and the other tabs keep them', async () => {
    const started = { item: 'b1', title: 'Our Environment', content_type: 'textbook', external_url: '', file_url: null, completion_percentage: '40.00', last_position: 4 };
    mockHub = libraryHubFrom({ items: [{ ...BOOK, class_level_name: '' }, newer], continueReading: [started], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(order()).toEqual(['Map Reading']);
    await fireEvent.press(screen.getByRole('tab', { name: 'New Releases' }));
    expect(order()).toEqual(['Map Reading', 'Our Environment']);
  });

  it('shows as many books for a subject as its count says, the one being read included', async () => {
    const started = { item: 'b1', title: 'Our Environment', content_type: 'textbook', external_url: '', file_url: null, completion_percentage: '40.00', last_position: 4 };
    const soils: LibraryItem = { ...BOOK, id: 's1', title: 'Soils', class_level_name: '' };
    mockHub = libraryHubFrom({ items: [{ ...BOOK, class_level_name: '' }, soils], continueReading: [started], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Subjects and filters' }));
    await fireEvent.press(screen.getByRole('button', { name: /^Social Studies\s+2$/ }));
    expect(screen.getByText('1–2 of 2 books')).toBeTruthy();
  });

  it('rates each book in stars, and says when nobody has yet', async () => {
    const rated: LibraryItem = { ...BOOK, id: 'r1', title: 'Rated Book', class_level_name: '', rating: 4.6, views: 1200 };
    mockHub = libraryHubFrom({ items: [rated, { ...BOOK, class_level_name: '' }], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(screen.getByLabelText('Rated 4.6 out of 5, 1.2K views')).toBeTruthy();
    expect(screen.getByText('Not yet rated')).toBeTruthy();
  });

  it('keeps the cover silent, so a screen reader meets each book once, and still says the teacher picked it', async () => {
    mockHub = libraryHubFrom({ items: [{ ...BOOK, class_level_name: '' }], continueReading: [], assigned: [{ item: 'b1' } as never], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(screen.getByTestId('book-cover', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId('book-cover')).toBeNull();
    expect(screen.getByText('Teacher’s pick')).toBeTruthy();
  });

  it('marks a book their teacher set on its cover, and My Books keeps to the books they saved', async () => {
    const saved: LibraryItem = { ...newer, saved: true };
    mockHub = libraryHubFrom({ items: [{ ...BOOK, class_level_name: '' }, saved], continueReading: [], assigned: [{ item: 'b1' } as never], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    expect(screen.getByText('Teacher’s pick')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Subjects and filters' }));
    await fireEvent.press(screen.getByRole('button', { name: /^My Books/ }));
    expect(order()).toEqual(['Map Reading']);
    await fireEvent.press(screen.getByRole('button', { name: /^Set by your teachers/ }));
    expect(order()).toEqual(['Our Environment']);
  });

  it('lists a chosen subject’s topics under it, and a topic narrows the books', async () => {
    const soils: LibraryItem = { ...BOOK, id: 's1', title: 'Soils', class_level_name: '', topic_name: 'Soil' };
    mockHub = libraryHubFrom({ items: [{ ...BOOK, class_level_name: '', topic_name: 'Weather' }, soils], continueReading: [], assigned: [], shelf: mockShelf, apiBase: 'https://api.maple.test' });
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Subjects and filters' }));
    expect(screen.queryByRole('button', { name: /^Soil(\s|$)/ })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: /^Social Studies(\s|$)/ }));
    await fireEvent.press(screen.getByRole('button', { name: /^Soil(\s|$)/ }));
    expect(screen.getByText('1–1 of 1 book')).toBeTruthy();
  });
});
