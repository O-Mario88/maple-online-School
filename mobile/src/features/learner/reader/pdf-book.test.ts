/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { clampPage, contentsFrom, contentWidth, type OutlineNode, readingProgress, startPage, ZOOM, zoomBy } from './pdf-book';

describe('reading an uploaded book in Maple', () => {
  test('it opens where the learner left off, or on the first page', () => {
    expect(startPage(12, 56)).toBe(12);
    expect(startPage(0, 56)).toBe(1);
    expect(startPage(80, 56)).toBe(56);
  });

  test('page turns stay inside the book', () => {
    expect(clampPage(0, 10)).toBe(1);
    expect(clampPage(11, 10)).toBe(10);
    expect(clampPage(4, 10)).toBe(4);
  });

  test('each page turn records the page and how far through the book it is', () => {
    expect(readingProgress(12, 56)).toEqual({ completion: 21.43, position: 12 });
    expect(readingProgress(56, 56)).toEqual({ completion: 100, position: 56 });
    expect(readingProgress(1, 0)).toEqual({ completion: 0, position: 1 });
  });

  test('zoom moves in steps and stops at its limits', () => {
    expect(zoomBy(ZOOM.start, 1)).toBe(1.2);
    expect(zoomBy(1.2, -1)).toBe(1);
    expect(zoomBy(ZOOM.max, 1)).toBe(ZOOM.max);
    expect(zoomBy(ZOOM.min, -1)).toBe(ZOOM.min);
  });

  test('the book’s own outline becomes its contents, two levels deep, skipping entries that lead nowhere', async () => {
    const outline: OutlineNode[] = [
      { title: 'Unit 1: Our Environment', dest: 'u1', items: [{ title: 'Chapter 1', dest: 'c1', items: [{ title: 'Too deep', dest: 'x', items: [] }] }] },
      { title: '  ', dest: 'blank', items: [] },
      { title: 'Broken link', dest: 'missing', items: [] },
      { title: 'Unit 2: Climate and Weather', dest: 'u2', items: [] },
    ];
    const pages: Record<string, number> = { u1: 1, c1: 3, x: 4, blank: 5, u2: 18 };
    const contents = await contentsFrom(outline, async (d) => (typeof d === 'string' ? (pages[d] ?? null) : null));
    expect(contents).toEqual([
      { title: 'Unit 1: Our Environment', page: 1, depth: 0 },
      { title: 'Chapter 1', page: 3, depth: 1 },
      { title: 'Unit 2: Climate and Weather', page: 18, depth: 0 },
    ]);
  });

  test('a page that fits the screen is centred on it, and only a wider one slides sideways', () => {
    expect(contentWidth(393, 373)).toBe(393);
    expect(contentWidth(1200, 1140)).toBe(1200);
    expect(contentWidth(393, 448)).toBeGreaterThan(448);
  });

  // A picture hides everything inside it from a screen reader, so a blind learner heard "Page 3" and no words.
  test('a page is announced as a group, so a screen reader reads the words on it', () => {
    const drawn = readFileSync(join(__dirname, 'PdfScroll.tsx'), 'utf8');
    expect(drawn).toMatch(/data-page=\{n\} role="group" aria-label=/);
  });
});
