/**
 * A book Maple holds opens where the learner left off: on the page Maple recorded (from any device), at
 * the line on that page this device last showed. Loading it again keeps the place being read, and words
 * selected on a page become a highlight, a note or a word to look up.
 */
import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { isValidElement, type ReactElement, type ReactNode } from 'react';

import type { LiveBook } from './live-book';
import type { PdfLoaded, PdfPagesProps } from './pdf-pages-props';
import type { ReadingSpot } from './reader-view';
import { useLiveReading } from './useLiveReading';

const mockAddHighlight = jest.fn();
let mockSaved: ReadingSpot | null = null;

const mockRecord = jest.fn();
jest.mock('@/lib/library/queries', () => ({ useRecordProgress: () => ({ mutate: mockRecord }) }));
jest.mock('@/lib/library/notes', () => ({
  useHighlights: () => ({ data: [] }),
  useHighlightActions: () => ({ add: { mutate: mockAddHighlight }, remove: { mutate: jest.fn() } }),
}));
jest.mock('./reading-spot', () => ({ savedSpot: async () => mockSaved, saveSpot: async () => undefined }));
function mockPdfPages(_: PdfPagesProps) {
  return null;
}
jest.mock('./PdfPages', () => ({ PDF_IN_APP: true, PdfPages: mockPdfPages }));

const LOADED: PdfLoaded = { pages: 12, contents: [], aspect: Math.SQRT2 };
const book = (lastPosition: number) => ({ id: 'b1', file: 'https://maple.test/book.pdf', lastPosition }) as LiveBook;

/** The props the reader handed its page view. */
function pageView(view: ReactNode): PdfPagesProps {
  const find = (node: ReactNode): PdfPagesProps | null => {
    if (Array.isArray(node)) return node.map(find).find(Boolean) ?? null;
    if (!isValidElement(node)) return null;
    const el = node as ReactElement<PdfPagesProps & { children?: ReactNode }>;
    if (el.type === mockPdfPages) return el.props;
    return find(el.props.children);
  };
  const found = find(view);
  if (!found) throw new Error('no page view');
  return found;
}

beforeEach(() => {
  mockSaved = null;
  mockAddHighlight.mockClear();
});

test('the book opens on the page Maple recorded, at the top of it on a new device', async () => {
  const { result } = await renderHook(() => useLiveReading(book(6)));
  await act(async () => pageView(result.current!.view).onLoad(LOADED));
  expect(pageView(result.current!.view).goTo).toMatchObject({ page: 6, offset: 0 });
  expect(result.current!.pages).toBe(12);
});

test('a teacher’s study task opens the book at the page it names, over where the learner left off', async () => {
  mockSaved = { page: 6, offset: 0.4 };
  const { result } = await renderHook(() => useLiveReading(book(6), 18));
  await act(async () => pageView(result.current!.view).onLoad({ ...LOADED, pages: 40 }));
  expect(pageView(result.current!.view).goTo).toMatchObject({ page: 18, offset: 0 });
});

test('on the device it was read on, it opens at the line the learner left', async () => {
  mockSaved = { page: 6, offset: 0.4 };
  const { result } = await renderHook(() => useLiveReading(book(6)));
  await act(async () => pageView(result.current!.view).onLoad(LOADED));
  expect(pageView(result.current!.view).goTo).toMatchObject({ page: 6, offset: 0.4 });
});

test('a page read further on another device wins over this device’s line', async () => {
  mockSaved = { page: 3, offset: 0.4 };
  const { result } = await renderHook(() => useLiveReading(book(6)));
  await act(async () => pageView(result.current!.view).onLoad(LOADED));
  expect(pageView(result.current!.view).goTo).toMatchObject({ page: 6, offset: 0 });
});

test('loading the book again keeps the place being read', async () => {
  const { result } = await renderHook(() => useLiveReading(book(6)));
  await act(async () => pageView(result.current!.view).onLoad(LOADED));
  await act(async () => pageView(result.current!.view).onPosition({ page: 9, offset: 0.2 }));
  expect(result.current!.page).toBe(9);
  await act(async () => pageView(result.current!.view).onLoad(LOADED));
  expect(pageView(result.current!.view).goTo).toMatchObject({ page: 9, offset: 0.2 });
});

test('a book never opened starts on its first page', async () => {
  const { result } = await renderHook(() => useLiveReading(book(0)));
  await act(async () => pageView(result.current!.view).onLoad(LOADED));
  expect(pageView(result.current!.view).goTo).toMatchObject({ page: 1, offset: 0 });
});

test('selected words become a highlight, a note to write, or a word to look up', async () => {
  const { result } = await renderHook(() => useLiveReading(book(1)));
  await act(async () => pageView(result.current!.view).onLoad(LOADED));
  const rects: [number, number, number, number][] = [[0.1, 0.2, 0.5, 0.02]];
  await act(async () => pageView(result.current!.view).onAction({ kind: 'highlight', page: 2, quote: 'a decimal', rects, color: 'green' }));
  expect(mockAddHighlight).toHaveBeenCalledWith({ page: 2, quote: 'a decimal', rects, color: 'green' }, expect.anything());
  await act(async () => pageView(result.current!.view).onAction({ kind: 'note', page: 2, quote: 'a decimal' }));
  expect(result.current!.request).toMatchObject({ kind: 'note', page: 2, quote: 'a decimal' });
  await act(async () => pageView(result.current!.view).onAction({ kind: 'define', word: 'decimal' }));
  expect(result.current!.request).toMatchObject({ kind: 'define', word: 'decimal' });
});

test('Maple hears which page is open while it stays open, and as the reader closes', async () => {
  jest.useFakeTimers();
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  mockRecord.mockClear();
  const { result, unmount } = await renderHook(() => useLiveReading({ ...book(6), keepsProgress: true }));
  await act(async () => pageView(result.current!.view).onLoad(LOADED));
  await act(async () => pageView(result.current!.view).onPosition({ page: 6, offset: 0 }));
  await act(async () => jest.advanceTimersByTime(1500));
  expect(mockRecord).toHaveBeenCalledTimes(1);
  expect(mockRecord).toHaveBeenLastCalledWith(expect.objectContaining({ position: 6, new_visit: true }));
  await act(async () => jest.advanceTimersByTime(40_000));
  expect(mockRecord).toHaveBeenCalledTimes(3);
  expect(mockRecord).toHaveBeenLastCalledWith(expect.objectContaining({ position: 6, staying: true }));
  await unmount();
  expect(mockRecord).toHaveBeenCalledTimes(4);
  jest.useRealTimers();
});
