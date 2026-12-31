import { CoverPalette } from '@/constants/cover-palette';
import { contrast, isPurple } from '@/lib/design-system/color';

import { coverTitleSize, coverStyle, MOTIFS } from './cover-style';

describe('a generated cover', () => {
  it('is the same every time for the same book, so a cover never changes between visits', () => {
    const a = coverStyle({ id: 'b1', title: 'Quadratic Equations', subject: 'Mathematics' });
    const b = coverStyle({ id: 'b1', title: 'Quadratic Equations', subject: 'Mathematics' });
    expect(a).toEqual(b);
  });

  it("draws the subject's own picture: a graph for mathematics, a flask for chemistry, a map for geography", () => {
    expect(coverStyle({ id: '1', title: 'Quadratic Equations', subject: 'Mathematics' }).motif).toBe('parabola');
    expect(coverStyle({ id: '2', title: 'Basic Algebra', subject: 'Mathematics' }).motif).toBe('line');
    expect(coverStyle({ id: '3', title: 'Acids and Bases', subject: 'Chemistry' }).motif).toBe('flask');
    expect(coverStyle({ id: '4', title: 'Map Reading', subject: 'Geography' }).motif).toBe('compass');
    expect(coverStyle({ id: '5', title: 'Landforms of East Africa', subject: 'Geography' }).motif).toBe('mountains');
  });

  it('marks a past paper or practice pack as an examination document whatever its subject', () => {
    expect(coverStyle({ id: '6', title: 'Mathematics Practice Paper 2023', subject: 'Mathematics', type: 'Practice Papers' }).motif).toBe('check');
  });

  it('has a picture for a subject it does not know', () => {
    expect(MOTIFS).toContain(coverStyle({ id: '7', title: 'Something', subject: 'Kiswahili' }).motif);
  });

  it('keeps to the Maple palette: no purple, a title readable on its ground and an accent that shows', () => {
    for (const ground of CoverPalette.grounds) {
      expect(isPurple(ground)).toBe(false);
      expect(contrast(CoverPalette.ink, ground)).toBeGreaterThanOrEqual(4.5);
      for (const accent of CoverPalette.accents) expect(contrast(accent, ground)).toBeGreaterThanOrEqual(3);
    }
  });

  it('varies its colours across books', () => {
    const grounds = new Set(Array.from({ length: 30 }, (_, i) => coverStyle({ id: `id-${i}`, title: `Book ${i}`, subject: 'Biology' }).ground));
    expect(grounds.size).toBeGreaterThan(3);
  });
});

describe('coverTitleSize', () => {
  it("keeps the cover's usual size when every word fits on a line", () => {
    expect(coverTitleSize('Acids, Bases & Salts', 100)).toBe(12);
  });

  it('shrinks the title so its longest word never breaks across lines', () => {
    const size = coverTitleSize('Formal Writing & Comprehension', 88);
    expect(size).toBeLessThan(coverTitleSize('Formal Writing', 88));
    expect('Comprehension'.length * size * 0.62).toBeLessThanOrEqual(88 * 0.84);
  });
});
