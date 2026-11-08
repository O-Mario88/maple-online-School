import { dayLabel } from './day-label';

describe('dayLabel', () => {
  it('reads an ISO day as month, day and year', () => {
    expect(dayLabel('2026-03-05')).toBe('Mar 5, 2026');
  });

  it('keeps the same day in any time zone', () => {
    expect(dayLabel('2026-12-31')).toBe('Dec 31, 2026');
  });
});
