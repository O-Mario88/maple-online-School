import { menuTop } from './menu-place';

describe('where a small menu opens', () => {
  const screen = 800;

  test('it opens under its button when there is room', () => {
    expect(menuTop({ y: 100, h: 20 }, 120, screen)).toBe(124);
  });

  test('it opens above its button when it would run off the bottom', () => {
    expect(menuTop({ y: 740, h: 20 }, 120, screen)).toBe(616);
  });

  test('it stays on the screen when neither side has room', () => {
    expect(menuTop({ y: 60, h: 20 }, 760, screen)).toBe(8);
  });
});
