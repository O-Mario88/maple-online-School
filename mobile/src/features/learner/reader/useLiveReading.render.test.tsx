/**
 * A book Maple holds opens where the learner left off, and loading it again (a retry, or the page view
 * reloading) keeps the page they are on.
 */
import { act, renderHook } from '@testing-library/react-native';

import type { LiveBook } from './live-book';
import type { PdfLoaded, PdfPagesProps } from './pdf-pages-props';
import { useLiveReading } from './useLiveReading';

jest.mock('@/lib/library/queries', () => ({ useRecordProgress: () => ({ mutate: jest.fn() }) }));
jest.mock('./PdfPages', () => ({ PDF_IN_APP: true, PdfPages: (_: PdfPagesProps) => null }));

const LOADED: PdfLoaded = { pages: 12, contents: [], aspect: Math.SQRT2 };
const book = (lastPosition: number) => ({ id: 'b1', file: 'https://maple.test/book.pdf', lastPosition }) as LiveBook;

/** The props the reader handed its page view, whose onLoad the test calls as the view would. */
function pageView(view: React.ReactNode): PdfPagesProps {
  const wrap = view as React.ReactElement<{ children: React.ReactElement<{ children: React.ReactElement<PdfPagesProps>[] }> }>;
  const pages = wrap.props.children.props.children[1];
  return pages.props;
}

test('the book opens on the page the learner left off at', async () => {
  const { result } = await renderHook(() => useLiveReading(book(6)));
  await act(async () => pageView(result.current!.view).onLoad(LOADED));
  expect(result.current!.page).toBe(6);
  expect(result.current!.pages).toBe(12);
});

test('loading the book again keeps the page being read', async () => {
  const { result } = await renderHook(() => useLiveReading(book(6)));
  await act(async () => pageView(result.current!.view).onLoad(LOADED));
  await act(async () => result.current!.turnTo(9));
  await act(async () => pageView(result.current!.view).onLoad(LOADED));
  expect(result.current!.page).toBe(9);
});

test('a book never opened starts on its first page', async () => {
  const { result } = await renderHook(() => useLiveReading(book(0)));
  await act(async () => pageView(result.current!.view).onLoad(LOADED));
  expect(result.current!.page).toBe(1);
});
