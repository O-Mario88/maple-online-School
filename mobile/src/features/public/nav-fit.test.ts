import { fitLinks } from './nav-fit';

describe('fitLinks', () => {
  const widths = [40, 60, 80, 80];
  const gap = 20;
  const more = 50;

  test('shows every link when they all fit', () => {
    // 40 + 60 + 80 + 80 and three gaps = 320.
    expect(fitLinks(widths, 320, gap, more)).toBe(4);
  });

  test('keeps room for More when some links do not fit', () => {
    // Three links (180 + 2 gaps = 220) plus a gap and More (70) = 290.
    expect(fitLinks(widths, 319, gap, more)).toBe(3);
    expect(fitLinks(widths, 289, gap, more)).toBe(2);
  });

  test('shows only More when no link fits beside it', () => {
    expect(fitLinks(widths, 60, gap, more)).toBe(0);
  });

  test('shows every link until the widths and the room are measured', () => {
    expect(fitLinks([40, undefined, 80], 500, gap, more)).toBe(3);
    expect(fitLinks(widths, null, gap, more)).toBe(4);
  });
});
