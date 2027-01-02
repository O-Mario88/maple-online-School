import { act, render, screen } from '@testing-library/react-native';

import type { LibraryFileCard } from '../library-data';
import { FileCover } from './FileCover';

const mockShown = jest.fn();
jest.mock('@/components/picture', () => ({ Image: (p: unknown) => (mockShown(p), null) }));

const pdf = { id: 'a', title: 'Notes.pdf', kind: 'pdf', videoThumb: { uri: 'http://api.test/front' } } as LibraryFileCard;
const shown = () => mockShown.mock.lastCall?.[0];
const loaded = (width: number, height: number) => act(() => shown().onLoad({ source: { width, height } }));

it('fills the cover with the top of an upright page, and shows a wide one whole', async () => {
  await render(<FileCover file={pdf} width={127} height={183} />);
  await loaded(480, 679);
  expect(shown()).toMatchObject({ contentFit: 'cover', contentPosition: 'top' });
  await loaded(480, 339);
  expect(shown()).toMatchObject({ contentFit: 'contain', contentPosition: 'center' });
});

it('fills the cover with a video’s still, however wide', async () => {
  await render(<FileCover file={{ ...pdf, kind: 'mp4' }} width={127} height={183} />);
  await loaded(480, 270);
  expect(shown()).toMatchObject({ contentFit: 'cover' });
});

it('draws a cover when the picture can’t be shown', async () => {
  await render(<FileCover file={pdf} width={127} height={183} />);
  expect(screen.queryByText('TEACHER’S FILE', { includeHiddenElements: true })).toBeNull();
  await act(() => shown().onError());
  expect(screen.getByText('TEACHER’S FILE', { includeHiddenElements: true })).toBeTruthy();
});
