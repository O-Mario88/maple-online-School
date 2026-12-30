/**
 * The library's catalogue in the look Edwin chose (25 Dec 2026): tabs of For You, New Releases, Most Read and Top
 * Rated, the words on each book's open button, and how a row of cards is fitted. No prices: nothing in Maple's library is sold.
 */
import { openLabel, rowColumns, tabOrder } from './catalogue';

const book = (id: string, over: Partial<{ views: number; rating: number; added: number }> = {}) => ({
  id,
  title: id,
  views: 0,
  rating: 0,
  added: 0,
  ...over,
});

const none = { started: [], teacherPicks: [], recommended: [] };

describe('tabOrder', () => {
  const books = [
    book('a', { views: 50, rating: 4.9, added: 1 }),
    book('b', { views: 900, rating: 3.1, added: 3 }),
    book('c', { views: 10, rating: 4.2, added: 2 }),
    book('d', { views: 300, rating: 4.5, added: 4 }),
  ];

  test('For You puts what the learner has started first, then their teachers’ picks, then the recommended, then the best rated', () => {
    const order = tabOrder(books, 'for-you', { started: ['c'], teacherPicks: ['d'], recommended: ['b'] });
    expect(order.map((b) => b.id)).toEqual(['c', 'd', 'b', 'a']);
  });

  test('For You leaves out the books already in Continue reading', () => {
    const order = tabOrder(books, 'for-you', { ...none, reading: ['a', 'c'] });
    expect(order.map((b) => b.id)).toEqual(['d', 'b']);
    expect(tabOrder(books, 'new', { ...none, reading: ['a', 'c'] })).toHaveLength(4);
  });

  test('New Releases is newest first, Most Read most viewed first and Top Rated best rated first', () => {
    expect(tabOrder(books, 'new', none).map((b) => b.id)).toEqual(['d', 'b', 'c', 'a']);
    expect(tabOrder(books, 'most-read', none).map((b) => b.id)).toEqual(['b', 'd', 'a', 'c']);
    expect(tabOrder(books, 'top-rated', none).map((b) => b.id)).toEqual(['a', 'd', 'c', 'b']);
  });

  test('the books passed in are left as they were', () => {
    const before = books.map((b) => b.id);
    tabOrder(books, 'new', none);
    expect(books.map((b) => b.id)).toEqual(before);
  });
});

describe('openLabel', () => {
  test('a started resource continues; otherwise the words fit what it is', () => {
    expect(openLabel('E-books', true)).toBe('Continue');
    expect(openLabel('E-books', false)).toBe('Read');
    expect(openLabel('Articles', false)).toBe('Read notes');
    expect(openLabel('Videos', false)).toBe('Watch');
    expect(openLabel('Audiobooks', false)).toBe('Listen');
    expect(openLabel('Practice Papers', false)).toBe('Open paper');
    expect(openLabel('Teacher Guides', false)).toBe('Open');
    expect(openLabel('Flashcards', false)).toBe('Practise');
  });
});

describe('rowColumns', () => {
  const fit = { minWidth: 300, max: 3, gap: 16 };
  test('two cards share a wide row between them instead of leaving an empty third slot', () => {
    expect(rowColumns(1062, 2, fit)).toBe(2);
  });
  test('more cards than fit keep the most columns the width allows', () => {
    expect(rowColumns(1062, 5, fit)).toBe(3);
    expect(rowColumns(700, 5, fit)).toBe(2);
  });
  test('a narrow space or a single card takes one column', () => {
    expect(rowColumns(500, 4, fit)).toBe(1);
    expect(rowColumns(1062, 1, fit)).toBe(1);
  });
});
