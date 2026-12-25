import type { ShelfType } from './hub';
import { cardTitle, classChoices, formatLine, gridColumns, levelBand, pageNumbers, paginate, progressLine, shortLevel, sortBooks } from './explore';

interface TestBook {
  id: string;
  title: string;
  type: ShelfType;
  views: number;
  rating: number;
  added?: number;
  format?: string;
  sizeBytes?: number;
  minutes?: number;
}

const book = (id: string, over: Partial<TestBook> = {}): TestBook => ({
  id,
  title: id,
  type: 'E-books',
  views: 0,
  rating: 0,
  ...over,
});

describe('shortLevel', () => {
  it('writes a class the way the cards and covers show it', () => {
    expect(shortLevel('Senior 3')).toBe('S3');
    expect(shortLevel('Primary 6')).toBe('P6');
  });

  it('leaves a book for every level blank and keeps other names', () => {
    expect(shortLevel('')).toBe('');
    expect(shortLevel('Nursery')).toBe('Nursery');
  });
});

describe('classChoices', () => {
  const all = ['Primary 4', 'Primary 5', 'Primary 6', 'Primary 7', 'Senior 1', 'Senior 2', 'Senior 3', 'Senior 4', 'Senior 5', 'Senior 6'];

  it('offers a lower secondary learner only the lower secondary classes, never primary ones', () => {
    expect(classChoices(all, ['Senior 3'])).toEqual(['Senior 1', 'Senior 2', 'Senior 3', 'Senior 4']);
  });

  it('keeps every band a learner is in', () => {
    expect(classChoices(all, ['Primary 7', 'Senior 5'])).toEqual(['Primary 4', 'Primary 5', 'Primary 6', 'Primary 7', 'Senior 5', 'Senior 6']);
  });

  it('offers everything to someone with no class (a teacher or Maple staff)', () => {
    expect(classChoices(all, [])).toEqual(all);
  });

  it('names the band of a class', () => {
    expect(levelBand('Primary 5')).toBe('primary');
    expect(levelBand('Senior 4')).toBe('lower');
    expect(levelBand('Senior 6')).toBe('upper');
    expect(levelBand('')).toBeNull();
  });
});

describe('gridColumns', () => {
  it('fits as many cards as the width holds at their minimum width', () => {
    expect(gridColumns(1440, 240, 16, 6)).toBe(5);
    expect(gridColumns(1000, 240, 16, 6)).toBe(3);
  });

  it('drops to one column rather than squeezing a card under its minimum', () => {
    expect(gridColumns(300, 240, 16, 6)).toBe(1);
    expect(gridColumns(0, 240, 16, 6)).toBe(1);
  });

  it('never goes past the most columns allowed', () => {
    expect(gridColumns(4000, 240, 16, 6)).toBe(6);
  });
});

describe('paginate', () => {
  const list = Array.from({ length: 45 }, (_, i) => i);

  it('reads "1–15 of 45" on the first page', () => {
    expect(paginate(list, 1, 15)).toMatchObject({ page: 1, pages: 3, from: 1, to: 15, total: 45 });
    expect(paginate(list, 1, 15).items).toHaveLength(15);
  });

  it('keeps a page past the end on the last page', () => {
    expect(paginate(list, 9, 15)).toMatchObject({ page: 3, from: 31, to: 45 });
  });

  it('reads 0 of 0 with nothing to show', () => {
    expect(paginate([], 1, 15)).toMatchObject({ page: 1, pages: 1, from: 0, to: 0, total: 0, items: [] });
  });
});

describe('pageNumbers', () => {
  it('lists every page when there are few', () => {
    expect(pageNumbers(2, 3)).toEqual([1, 2, 3]);
  });

  it('keeps the first, last and neighbouring pages when there are many', () => {
    expect(pageNumbers(6, 12)).toEqual([1, 'gap', 5, 6, 7, 'gap', 12]);
    expect(pageNumbers(1, 12)).toEqual([1, 2, 'gap', 12]);
  });
});

describe('sortBooks', () => {
  const books = [book('a', { views: 10, rating: 4.1, added: 3 }), book('b', { views: 90, rating: 4.9, added: 1 }), book('c', { views: 50, rating: 4.5, added: 2, title: 'Algebra' })];

  it('puts the recommended books first, in their order, then the best rated', () => {
    expect(sortBooks(books, 'recommended', ['c']).map((b) => b.id)).toEqual(['c', 'b', 'a']);
  });

  it('sorts by views, newest and title', () => {
    expect(sortBooks(books, 'popular', []).map((b) => b.id)).toEqual(['b', 'c', 'a']);
    expect(sortBooks(books, 'newest', []).map((b) => b.id)).toEqual(['a', 'c', 'b']);
    expect(sortBooks(books, 'title', []).map((b) => b.title)).toEqual(['a', 'Algebra', 'b']);
  });

  it('leaves the list it was given as it was', () => {
    const before = books.map((b) => b.id);
    sortBooks(books, 'popular', []);
    expect(books.map((b) => b.id)).toEqual(before);
  });
});

describe('formatLine', () => {
  it('names a PDF with its size', () => {
    expect(formatLine(book('a', { format: 'PDF', sizeBytes: 2_516_582 }))).toBe('PDF · 2.4 MB');
  });

  it('names a video with its length', () => {
    expect(formatLine(book('a', { type: 'Videos', format: 'Video', minutes: 12 }))).toBe('Video · 12 min');
  });

  it('falls back to the kind of resource', () => {
    expect(formatLine(book('a'))).toBe('eBook');
    expect(formatLine(book('a', { type: 'Practice Papers' }))).toBe('Practice paper');
  });
});

describe('progressLine', () => {
  it('reads the page a book was left on', () => {
    expect(progressLine(0.65, 65, 'E-books')).toBe('Page 65 · 65% read');
  });

  it('reads the share only when no page is known', () => {
    expect(progressLine(0.4, 0, 'E-books')).toBe('40% read');
  });

  it('reads how far into a video', () => {
    expect(progressLine(0.56, 504, 'Videos')).toBe('8:24 in · 56% watched');
  });
});

describe('cardTitle', () => {
  it('drops the subject and class the card already shows', () => {
    expect(cardTitle({ title: 'Mathematics: Quadratic Equations & Graphs (S3)', subject: 'Mathematics', level: 'Senior 3' })).toBe('Quadratic Equations & Graphs');
    expect(cardTitle({ title: 'Physics - Linear Motion (Senior 3)', subject: 'Physics', level: 'Senior 3' })).toBe('Linear Motion');
  });

  it("keeps a title's own words when they are not the card's subject or class", () => {
    expect(cardTitle({ title: 'History & Political Education: East Africa (S4)', subject: 'History', level: 'Senior 3' })).toBe('History & Political Education: East Africa (S4)');
    expect(cardTitle({ title: 'Mathematics', subject: 'Mathematics', level: 'Senior 3' })).toBe('Mathematics');
    expect(cardTitle({ title: 'Our Environment', subject: 'Social Studies', level: '' })).toBe('Our Environment');
  });
});
