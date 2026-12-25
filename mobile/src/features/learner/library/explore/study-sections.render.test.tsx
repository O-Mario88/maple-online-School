/**
 * Study collections on the library page (Edwin's audit, 23 Dec 2026, section 7): the learner groups books under names
 * of their own, opens a collection to see its books, and saves a book to My Books or a collection from one small box.
 * Below them, the Skill Tree and exam readiness say where the learner's reading is most needed.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { libraryHubFrom } from '@/lib/library/hub-from-api';
import type { LibraryItem, LibraryShelf } from '@/lib/library/library';
import type { SkillsSummary } from '@/lib/library/readiness';

import { type CollectionsApi, LibraryPage } from './LibraryPage';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn(), back: jest.fn() } }));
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

const shelf: LibraryShelf = { saved: 0, bookmarks: 0, notes: 0, recently_viewed: 0, levels: [], finished: [], subjects: [] };
const item = (id: string, title: string): LibraryItem =>
  ({
    id,
    title,
    description: '',
    content_type: 'textbook',
    owner_type: 'institution',
    visibility_scope: 'institution',
    publication_status: 'published',
    moderation_status: 'approved',
    rejection_reason: '',
    file_url: `/media/library/${id}.pdf`,
    external_url: '',
    language: 'en',
    is_featured: false,
    created_at: '2026-10-01T09:00:00Z',
    updated_at: '2026-10-01T09:00:00Z',
    published_at: '2026-10-01T09:00:00Z',
    uploaded_by: 3,
    uploader_name: 'Sarah N.',
    subject_name: 'Biology',
    topic_name: '',
    class_level_name: 'S3',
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
    views: 0,
    views_this_month: 0,
    likes: 0,
    comments: 0,
    rating: null,
    saved: false,
  }) as LibraryItem;
const hub = libraryHubFrom({ items: [item('b1', 'Cells and Tissues'), { ...item('b2', 'Respiration'), class_level_name: 'S5' } as LibraryItem], continueReading: [], assigned: [], shelf, apiBase: 'https://api.maple.test' });

const api = (list: CollectionsApi['list']): CollectionsApi => ({
  list,
  make: jest.fn(() => Promise.resolve()),
  rename: jest.fn(() => Promise.resolve()),
  remove: jest.fn(() => Promise.resolve()),
  setCollected: jest.fn(() => Promise.resolve()),
});

const draw = (collections?: CollectionsApi, onSave = jest.fn(), skills?: SkillsSummary) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <LibraryPage hub={hub} start={{}} crumbs={['Digital Library']} onSave={onSave} collections={collections} skills={skills} />
    </SafeAreaProvider>,
  );

describe('the library’s study collections', () => {
  test('with none yet, the section says what a collection is for, and Create collection makes one by name', async () => {
    const c = api([]);
    await draw(c);
    expect(screen.getByRole('heading', { name: 'Study collections' })).toBeTruthy();
    expect(screen.getByText('Group books for a goal, such as UCE revision.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Create collection' }));
    expect(screen.getByTestId('collection-name-box')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Collection name'), '  UCE revision ');
    await fireEvent.press(screen.getByRole('button', { name: 'Create' }));
    expect(c.make).toHaveBeenCalledWith('UCE revision');
    await waitFor(() => expect(screen.queryByTestId('collection-name-box')).toBeNull());
  });

  test('a name the API refuses keeps the box open with its reason', async () => {
    const c = { ...api([]), make: jest.fn(() => Promise.reject(new Error('You already have a collection with that name.'))) };
    await draw(c);
    await fireEvent.press(screen.getByRole('button', { name: 'Create collection' }));
    await fireEvent.changeText(screen.getByLabelText('Collection name'), 'UCE revision');
    await fireEvent.press(screen.getByRole('button', { name: 'Create' }));
    expect(await screen.findByText('You already have a collection with that name.')).toBeTruthy();
    expect(screen.getByTestId('collection-name-box')).toBeTruthy();
  });

  test('opening a collection shows only its books, with a chip to leave it', async () => {
    // b9 is no longer in the learner's library, so it is neither counted nor shown.
    await draw(api([{ id: 7, name: 'UCE revision', items: ['b2', 'b9'] }]));
    expect(screen.getByText('1 book')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Open UCE revision' }));
    expect(screen.getByText('1–1 of 1 book')).toBeTruthy();
    expect(screen.queryAllByText('Cells and Tissues')).toHaveLength(0);
    await fireEvent.press(screen.getByRole('button', { name: 'Remove the filter UCE revision' }));
    expect(screen.getAllByText('Cells and Tissues').length).toBeGreaterThan(0);
  });

  test('with collections, a book’s save button opens one box for My Books and each collection', async () => {
    const onSave = jest.fn();
    const c = api([{ id: 7, name: 'UCE revision', items: ['b2'] }]);
    await draw(c, onSave);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Save Cells and Tissues' })[0]);
    expect(screen.getByTestId('save-to-box')).toBeTruthy();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'UCE revision' }));
    expect(c.setCollected).toHaveBeenCalledWith(7, 'b1', true);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'My Books' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ id: 'b1' }));
  });

  test('without collections, the save button still adds to My Books at once', async () => {
    const onSave = jest.fn();
    await draw(api([]), onSave);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Save Cells and Tissues to My Books' })[0]);
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ id: 'b1' }));
    expect(screen.queryByTestId('save-to-box')).toBeNull();
  });

  test('a collection is renamed in the same box, and deleted only after saying its books stay', async () => {
    const c = api([{ id: 7, name: 'UCE revision', items: [] }]);
    await draw(c);
    await fireEvent.press(screen.getByRole('button', { name: 'Change UCE revision' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Rename' }));
    await fireEvent.changeText(screen.getByLabelText('Collection name'), 'Mock exams');
    await fireEvent.press(screen.getByRole('button', { name: 'Save name' }));
    expect(c.rename).toHaveBeenCalledWith(7, 'Mock exams');
    await fireEvent.press(screen.getByRole('button', { name: 'Change UCE revision' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByText('The books stay in the library.')).toBeTruthy();
    expect(c.remove).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Delete collection' }));
    expect(c.remove).toHaveBeenCalledWith(7);
  });
});

describe('the library’s skills and exam readiness', () => {
  const skills: SkillsSummary = {
    readiness: { label: 'Progressing well', summary: 'Steady examination progress.', coverage: 92, passRate: 67 },
    subjects: [
      { key: 'bio', name: 'Biology', mastered: 2, total: 10, next: 'Respiration', inLibrary: true },
      { key: 'art', name: 'Art and Design', mastered: 5, total: 10, next: '', inLibrary: false },
      { key: 'geo', name: 'Geography', mastered: 0, total: 1, next: '', inLibrary: false },
    ],
  };

  test('shows exam readiness with its figures, and each subject’s skills mastered with what to study next', async () => {
    await draw(undefined, jest.fn(), skills);
    expect(screen.getByRole('heading', { name: 'Your skills and exam readiness' })).toBeTruthy();
    expect(screen.getByText('Progressing well')).toBeTruthy();
    expect(screen.getByText('92% of topics covered')).toBeTruthy();
    expect(screen.getByText('67% of past papers passed')).toBeTruthy();
    expect(screen.getByText('2 of 10 skills mastered')).toBeTruthy();
    expect(screen.getByText('Next: Respiration')).toBeTruthy();
    expect(screen.getByText('0 of 1 skill mastered')).toBeTruthy();
    await fireEvent.press(screen.getByRole('link', { name: 'Open Skill Tree' }));
    expect(mockPush).toHaveBeenCalledWith('/learn/plan?tab=progress');
  });

  test('a subject with books narrows Explore books to it; one without books is not a button', async () => {
    await draw(undefined, jest.fn(), skills);
    expect(screen.queryByRole('button', { name: 'Find Art and Design books' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Find Biology books' }));
    expect(screen.getByRole('button', { name: 'Remove the filter Biology' })).toBeTruthy();
  });

  test('before any past paper the pass rate is left out, and with no summary there is no section', async () => {
    await draw(undefined, jest.fn(), { readiness: { label: 'More evidence needed', summary: '', coverage: 10, passRate: null }, subjects: [] });
    expect(screen.getByText('More evidence needed')).toBeTruthy();
    expect(screen.queryByText(/past papers passed/)).toBeNull();
    screen.unmount();
    await draw(undefined, jest.fn(), undefined);
    expect(screen.queryByRole('heading', { name: 'Your skills and exam readiness' })).toBeNull();
  });
});
