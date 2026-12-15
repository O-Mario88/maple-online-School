import { bookLine, BOOK_LABELS, chapterBrief, chapterDetail, chapterTone, CHAPTER_STATUS_LABELS, chapterGap, pagesFromLabel, pagesProblem, type BookChapter } from './books';

const chapter = (over: Partial<BookChapter> = {}): BookChapter => ({
  number: 1,
  topic: { id: 7, name: 'Cells' },
  code: 'BIO.1.1',
  term: 1,
  periods: 6,
  competency: 'Explains how cells make up living things',
  subtopics: ['Plant cells', 'Animal cells'],
  outcomes: [
    { id: 10, code: 'a', description: 'Know the parts of a cell' },
    { id: 11, code: 'b', description: 'Compare plant and animal cells' },
  ],
  books: [
    { book: 'learners_book', pages: 144, status: 'not_started', items: [], task: null },
    { book: 'teachers_guide', pages: 120, status: 'assigned', items: [], task: { id: 3, stage: 'assigned', assignee: { id: 5, name: 'Sarah N.' }, due_on: '2026-12-20' } },
  ],
  ...over,
});

describe('the book plan', () => {
  it('names each book and where its length comes from', () => {
    expect(BOOK_LABELS.learners_book).toBe('Learner’s Book');
    expect(BOOK_LABELS.teachers_guide).toBe('Teacher’s Guide');
    expect(pagesFromLabel('specification')).toBe('NCDC specification');
    expect(pagesFromLabel('default')).toBe('Maple default');
    expect(pagesFromLabel('set')).toBe('Set by Maple');
  });

  it('sums a book up by its pages and how far its chapters have come', () => {
    expect(bookLine({ book: 'learners_book', pages: 192, pages_from: 'specification', chapters: 12, approved: 3, in_progress: 2 })).toBe(
      '192 pages · 12 chapters · 3 approved · 2 in progress',
    );
    expect(bookLine({ book: 'teachers_guide', pages: 160, pages_from: 'default', chapters: 1, approved: 0, in_progress: 0 })).toBe('160 pages · 1 chapter');
  });

  it('shows a chapter’s status in words and tone', () => {
    expect(CHAPTER_STATUS_LABELS.not_started).toBe('Not started');
    expect(chapterTone('approved')).toBe('good');
    expect(chapterTone('in_review')).toBe('info');
    expect(chapterTone('changes_requested')).toBe('warning');
    expect(chapterTone('needs_update')).toBe('warning');
    expect(chapterTone('assigned')).toBe('accent');
    expect(chapterTone('not_started')).toBe('neutral');
  });

  it('describes a chapter in a book by its pages, term and periods, and who writes it', () => {
    const c = chapter();
    expect(chapterDetail(c, c.books[0])).toBe('144 pages · Term 1 · 6 periods');
    expect(chapterDetail(c, c.books[1])).toBe('120 pages · Term 1 · 6 periods · Sarah N. · Due 20 Dec 2026');
    expect(chapterDetail(chapter({ term: null, periods: null }), c.books[0])).toBe('144 pages');
  });

  it('turns a chapter not started into a gap to assign, with all its outcomes', () => {
    const gap = chapterGap(chapter());
    expect(gap).toEqual({ topic_id: 7, topic_name: 'Cells', kind: 'books', status: 'missing', outcomes: chapter().outcomes, assignable: true, task: null });
  });

  it('accepts 16 to 800 pages, or nothing to go back to the default', () => {
    expect(pagesProblem('192')).toBeNull();
    expect(pagesProblem('')).toBeNull();
    expect(pagesProblem('15')).toBe('A book has 16 to 800 pages.');
    expect(pagesProblem('801')).toBe('A book has 16 to 800 pages.');
    expect(pagesProblem('12.5')).toBe('A book has 16 to 800 pages.');
  });

  it('starts a chapter’s brief from its plan, within the brief’s limit', () => {
    const c = chapter();
    expect(chapterBrief('S1', 'Biology', c, c.books[0])).toBe(
      'Chapter 1 of the S1 Biology Learner’s Book, about 144 pages. Term 1, 6 periods. Competency: Explains how cells make up living things. ' +
        'Subtopics: Plant cells; Animal cells. Cover outcomes a and b. ' +
        'It holds: key words; competency and outcomes; introduction; activities; exercises; self-assessment; practical, project or home work; Activity of Integration; summary.',
    );
    expect(chapterBrief('S1', 'Biology', c, c.books[1])).toMatch(/ It holds: background; learning outcomes; .*; answers\.$/);
    const long = chapter({ competency: 'x'.repeat(1200), subtopics: [], outcomes: [], term: null, periods: null });
    const brief = chapterBrief('S1', 'Biology', long, long.books[1]);
    expect(brief.length).toBe(1000);
    expect(brief.endsWith('…')).toBe(true);
  });
});
