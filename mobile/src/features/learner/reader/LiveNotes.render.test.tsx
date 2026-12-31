/**
 * A learner's own notes in a book Maple holds: listed with their page and time, written on the page
 * they are reading, edited, deleted after a check, and a tap on one turns to its page.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPatch = jest.fn();
const mockDelete = jest.fn();
jest.mock('@/lib/api/client', () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: (...args: unknown[]) => mockPost(...args),
    PATCH: (...args: unknown[]) => mockPatch(...args),
    DELETE: (...args: unknown[]) => mockDelete(...args),
    PUT: jest.fn(),
  },
  API_URL: '',
}));

// eslint-disable-next-line import/first -- the panel must load after the mock above
import { LiveNotes } from './LiveNotes';

const BOOK = '05062b72-51b7-451e-b3f1-d5e5033b8ddf';
const at = (h: number, m: number) => new Date(2026, 11, 4, h, m).toISOString();
const NOTE = { id: 'n1', page: 4, body: 'Rivers carve valleys over time.', created_at: at(14, 15), updated_at: at(14, 15) };
const list = (results: unknown[]) => ({ data: { count: results.length, results }, error: undefined });

async function open(onGo = jest.fn(), page = 4, seed: { page: number; quote: string; seq: number } | null = null) {
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } })}>
      <LiveNotes item={BOOK} page={page} onGo={onGo} seed={seed} />
    </QueryClientProvider>,
  );
  return onGo;
}

beforeEach(() => {
  jest.clearAllMocks();
});

test('the learner’s notes are listed with their page and time', async () => {
  mockGet.mockResolvedValue(list([NOTE]));
  await open();
  expect(await screen.findByText('Page 4 • 2:15 PM')).toBeTruthy();
  expect(screen.getByText('Rivers carve valleys over time.')).toBeTruthy();
  expect(mockGet).toHaveBeenCalledWith('/api/v1/library/items/{id}/notes/', { params: { path: { id: BOOK } } });
});

test('with no notes yet it says what notes are for, and that they are kept with the account', async () => {
  mockGet.mockResolvedValue(list([]));
  await open();
  expect(await screen.findByText('No notes yet')).toBeTruthy();
  expect(screen.getByText('Saved securely')).toBeTruthy();
});

test('a new note is written on the page being read', async () => {
  mockGet.mockResolvedValueOnce(list([])).mockResolvedValue(list([{ ...NOTE, page: 7, body: 'Rain feeds the rivers.' }]));
  mockPost.mockResolvedValue({ data: { ...NOTE, page: 7, body: 'Rain feeds the rivers.' }, error: undefined });
  await open(jest.fn(), 7);
  await fireEvent.press(await screen.findByRole('button', { name: 'Add Note' }));
  await fireEvent.changeText(screen.getByLabelText('Note on page 7'), '  Rain feeds the rivers.  ');
  await act(async () => {
    fireEvent.press(screen.getByRole('button', { name: 'Save note' }));
  });
  expect(mockPost).toHaveBeenCalledWith('/api/v1/library/items/{id}/notes/', { params: { path: { id: BOOK } }, body: { page: 7, body: 'Rain feeds the rivers.' } });
  expect(await screen.findByText('Rain feeds the rivers.')).toBeTruthy();
});

test('a blank note is not saved', async () => {
  mockGet.mockResolvedValue(list([]));
  await open();
  await fireEvent.press(await screen.findByRole('button', { name: 'Add Note' }));
  await fireEvent.changeText(screen.getByLabelText('Note on page 4'), '   ');
  expect(screen.getByRole('button', { name: 'Save note' })).toBeDisabled();
});

test('a tap on a note turns to its page', async () => {
  mockGet.mockResolvedValue(list([NOTE]));
  const onGo = await open(jest.fn(), 1);
  await fireEvent.press(await screen.findByRole('button', { name: 'Go to page 4' }));
  expect(onGo).toHaveBeenCalledWith(4);
});

test('a note is changed in place', async () => {
  mockGet.mockResolvedValue(list([NOTE]));
  mockPatch.mockResolvedValue({ data: { ...NOTE, body: 'Rivers carve deep valleys.' }, error: undefined });
  await open();
  await fireEvent.press(await screen.findByRole('button', { name: 'Edit note on page 4' }));
  await fireEvent.changeText(screen.getByLabelText('Note on page 4'), 'Rivers carve deep valleys.');
  await act(async () => {
    fireEvent.press(screen.getByRole('button', { name: 'Save note' }));
  });
  expect(mockPatch).toHaveBeenCalledWith('/api/v1/library/notes/{note}/', { params: { path: { note: 'n1' } }, body: { body: 'Rivers carve deep valleys.', was: NOTE.body } });
});

test('a note changed on another device is not overwritten unseen', async () => {
  const there = { ...NOTE, body: 'Glaciers carve valleys too.' };
  mockGet.mockResolvedValueOnce(list([NOTE])).mockResolvedValue(list([there]));
  mockPatch.mockResolvedValueOnce({ data: undefined, error: { code: 'changed', detail: 'This note changed on another device.', current: there.body } }).mockResolvedValue({ data: NOTE, error: undefined });
  await open();
  await fireEvent.press(await screen.findByRole('button', { name: 'Edit note on page 4' }));
  await fireEvent.changeText(screen.getByLabelText('Note on page 4'), 'Mine');
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Save note' })));
  expect(await screen.findByText('This note changed on another device.')).toBeTruthy();
  expect(await screen.findByText(there.body)).toBeTruthy();
  expect(screen.getByDisplayValue('Mine')).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Save note' })));
  expect(mockPatch).toHaveBeenLastCalledWith('/api/v1/library/notes/{note}/', { params: { path: { note: 'n1' } }, body: { body: 'Mine', was: there.body } });
});

test('a note is deleted only once the learner confirms', async () => {
  mockGet.mockResolvedValueOnce(list([NOTE])).mockResolvedValue(list([]));
  mockDelete.mockResolvedValue({ data: undefined, error: undefined, response: { status: 204 } });
  await open();
  await fireEvent.press(await screen.findByRole('button', { name: 'Delete note on page 4' }));
  expect(mockDelete).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
  });
  expect(mockDelete).toHaveBeenCalledWith('/api/v1/library/notes/{note}/', { params: { path: { note: 'n1' } } });
  expect(await screen.findByText('No notes yet')).toBeTruthy();
});

test('a note that could not be saved says so and keeps the words', async () => {
  mockGet.mockResolvedValue(list([]));
  mockPost.mockResolvedValue({ data: undefined, error: { detail: 'You already keep 500 notes in this book.' } });
  await open();
  await fireEvent.press(await screen.findByRole('button', { name: 'Add Note' }));
  await fireEvent.changeText(screen.getByLabelText('Note on page 4'), 'One more');
  await act(async () => {
    fireEvent.press(screen.getByRole('button', { name: 'Save note' }));
  });
  expect(await screen.findByText('You already keep 500 notes in this book.')).toBeTruthy();
  expect(screen.getByDisplayValue('One more')).toBeTruthy();
});

test('a note started from words selected on a page opens on that page with the words quoted', async () => {
  mockGet.mockResolvedValue(list([]));
  mockPost.mockResolvedValue({ data: { ...NOTE, page: 9 }, error: undefined });
  await open(jest.fn(), 4, { page: 9, quote: 'A decimal point', seq: 1 });
  const field = await screen.findByLabelText('Note on page 9');
  expect(field.props.value).toBe('\u201cA decimal point\u201d\n');
  await act(async () => fireEvent.changeText(field, '\u201cA decimal point\u201d\nSeparates whole from part.'));
  await act(async () => fireEvent.press(screen.getByText('Save note')));
  expect(mockPost).toHaveBeenCalledWith('/api/v1/library/items/{id}/notes/', {
    params: { path: { id: BOOK } },
    body: { page: 9, body: '\u201cA decimal point\u201d\nSeparates whole from part.' },
  });
});
