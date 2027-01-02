import { Platform } from 'react-native';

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

  test('on the web the size and line height grow together, and the rest of the style is kept', () => {
    const os = jest.replaceProperty(Platform, 'OS', 'web');
    expect(fluidStyle({ fontSize: 26, lineHeight: 32, fontWeight: '700' }, 1.1)).toEqual({ fontSize: 28.6, lineHeight: 35.2, fontWeight: '700' });
    os.restore();
    expect(fluidStyle({ fontSize: 14, lineHeight: 20 }, 1)).toEqual({ fontSize: 14, lineHeight: 20 });
  });

  // An iPhone 17 is 402 points wide. Four lines of 20.6 came out a hair taller than the box iOS gave them, so the fourth
  // was left out and the third ran off the edge: "insurance and discoun".
  test('in the phone apps a line height is a whole number, so a paragraph never loses its last line', () => {
    expect(fluidStyle({ fontSize: 14, lineHeight: 20 }, fluidScale(402))).toEqual({ fontSize: 14.4, lineHeight: 21 });
    for (const width of [320, 360, 375, 393, 402, 430, 440, 768]) {
      for (const lineHeight of [16, 18, 20, 22, 24, 28, 32]) {
        expect(Number.isInteger(fluidStyle({ lineHeight }, fluidScale(width)).lineHeight)).toBe(true);
      }
    }
  });
});
