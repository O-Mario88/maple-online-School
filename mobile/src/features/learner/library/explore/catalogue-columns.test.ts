/**
 * How many books sit in a row (Edwin, 30 Dec 2026): three across on a laptop, two on a tablet, one on a phone, and a
 * page holds four rows of them.
 */
import { pageSizeFor } from './Catalogue';

describe('books to a row', () => {
  it('puts three books in a row beside the left column on a laptop, four rows to a page', () => {
    expect(pageSizeFor(1092)).toBe(12);
  });

  it('puts two in a row where three would be cramped', () => {
    expect(pageSizeFor(700)).toBe(8);
  });

  it('keeps one book to a row on a phone and in the list', () => {
    expect(pageSizeFor(340)).toBe(10);
    expect(pageSizeFor(1092, 'list')).toBe(10);
  });
});
