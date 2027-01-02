import type { LibraryFileCard } from '../library-data';
import { bytesOf, frontKey, nextFront } from './waiting';

const file = (id: string, bytes?: number, version = 1) => ({ id, version, drawFrom: bytes === undefined ? undefined : { uri: `/${id}`, mime: 'application/pdf', bytes } }) as LibraryFileCard;

it('takes the files that wait for a front one at a time, each once', () => {
  const files = [file('word'), file('a', 10), file('b', 10)];
  expect(nextFront(files, [])?.id).toBe('a');
  expect(nextFront(files, ['a-1'])?.id).toBe('b');
  expect(nextFront(files, ['a-1', 'b-1'])).toBeUndefined();
});

it('draws a corrected file again', () => {
  expect(nextFront([file('a', 10, 2)], ['a-1'])?.id).toBe('a');
  expect(frontKey(file('a', 10, 2))).toBe('a-2');
});

it('leaves a file too large for mobile data', () => {
  expect(nextFront([file('a', 50), file('b', 5)], [], 10)?.id).toBe('b');
});

it('reads the picture out of the address it comes in', () => {
  expect([...bytesOf('data:image/jpeg;base64,/9j/')]).toEqual([255, 216, 255]);
});
