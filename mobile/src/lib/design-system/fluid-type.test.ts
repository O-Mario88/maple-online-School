import { fluidScale, fluidStyle } from './fluid-type';

describe('type that follows the size of the screen', () => {
  test('a 390-point phone, the size the designs are drawn at, keeps the sizes as they are', () => {
    expect(fluidScale(390)).toBe(1);
  });

  test('a small phone sets text a little smaller, and never below nine tenths', () => {
    expect(fluidScale(360)).toBeCloseTo(0.92, 2);
    expect(fluidScale(320)).toBe(0.9);
  });

  test('a large phone or a tablet sets it a little larger, and never above the cap', () => {
    expect(fluidScale(430)).toBeCloseTo(1.1, 2);
    expect(fluidScale(768)).toBe(1.12);
  });

  test('a desktop keeps the sizes as designed', () => {
    expect(fluidScale(960)).toBe(1);
    expect(fluidScale(1440)).toBe(1);
  });

  test('the size and line height grow together, and the rest of the style is kept', () => {
    expect(fluidStyle({ fontSize: 26, lineHeight: 32, fontWeight: '700' }, 1.1)).toEqual({ fontSize: 28.6, lineHeight: 35.2, fontWeight: '700' });
    expect(fluidStyle({ fontSize: 14, lineHeight: 20 }, 1)).toEqual({ fontSize: 14, lineHeight: 20 });
  });
});
