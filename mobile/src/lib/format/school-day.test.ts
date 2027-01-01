import { readFileSync } from 'node:fs';
import path from 'node:path';

import { onDay } from '@/lib/school/offerings';

import { shippedFiles, SRC } from '../../../test/shipped-files';

// Uganda is three hours ahead of UTC: cut in UTC, anything done before 3 a.m. is dated the day before.
const IN_UTC = [
  /new Date\(\)\.toISOString\(\)\.slice\(0, ?(10|7)\)/, // "today"
  /\bnow\.toISOString\(\)\.slice\(0, ?(10|7)\)/,
  /_at\.slice\(0, ?(10|7)\)/, // the day of a moment the API sent
];

test('a moment just after midnight in Kampala is dated the new day', () => {
  expect(onDay('2026-12-31T22:28:19Z')).toBe(' on Jan 1, 2027');
  expect(onDay(null)).toBe('');
});

test('no page works out a day in UTC; they ask schoolDay', () => {
  const wrong = shippedFiles().filter((f) => IN_UTC.some((rx) => rx.test(readFileSync(path.join(SRC, f), 'utf8'))));
  expect(wrong).toEqual([]);
});
