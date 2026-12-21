import { realDay, visitTime, wholeNumber } from './dates';

test('keeps a visit at the East African time it was given', () => {
  expect(visitTime('2027-01-12', '10:00')).toBe('2027-01-12T07:00:00.000Z');
});

test('reads whole numbers and days on the calendar only', () => {
  expect([wholeNumber('1,200'), wholeNumber('0'), wholeNumber('12.5'), wholeNumber('')]).toEqual([1200, 0, null, null]);
  expect([realDay('2027-02-28'), realDay('2027-02-31'), realDay('')]).toEqual([true, false, false]);
});
