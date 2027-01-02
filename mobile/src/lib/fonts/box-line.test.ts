/**
 * An iPhone draws the words of a one-line box about three points low unless the box says how tall its line is, so the
 * words in every search box sat below their icon (seen by Edwin, 1 Jan 2027).
 */
import { boxLine } from './box-line';

it('gives a one-line box on an iPhone the line its type needs, in whole points', () => {
  expect(boxLine('ios', { fontSize: 13.5 }, false)).toEqual({ lineHeight: 17 });
  expect(boxLine('ios', { fontSize: 16 }, false)).toEqual({ lineHeight: 20 });
  expect(boxLine('ios', {}, undefined)).toEqual({ lineHeight: 17 });
});

it('leaves a box that has a line height, a box of many lines, and the other platforms', () => {
  expect(boxLine('ios', { fontSize: 16, lineHeight: 22 }, false)).toBeNull();
  expect(boxLine('ios', { fontSize: 16 }, true)).toBeNull();
  expect(boxLine('android', { fontSize: 16 }, false)).toBeNull();
  expect(boxLine('web', { fontSize: 16 }, false)).toBeNull();
});
