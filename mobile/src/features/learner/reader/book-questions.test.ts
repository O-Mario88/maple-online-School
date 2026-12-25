import { type BookQuestion, draftsFrom, inputFrom, newDraft, pagesLabel, pagesOf, problemWith, type ReaderQuestion, reached, stripLine } from './book-questions';

const asked = (over: Partial<ReaderQuestion> = {}): ReaderQuestion => ({ id: 1, class_title: 'Biology', from_page: 12, to_page: 14, quote: '', question: 'Why?', answer: '', skipped: false, ...over });
const saved = (over: Partial<BookQuestion> = {}): BookQuestion => ({ id: 1, from_page: 12, to_page: 14, quote: 'Topsoil', question: 'Why?', note: 'Roots.', to_check: false, left: 0, answers: [], ...over });

describe('when a question in a book opens', () => {
  it('opens on the last of its pages, or on reading past it', () => {
    expect(reached(asked(), 13, 14)).toBe(true);
    expect(reached(asked(), 13, 16)).toBe(true);
    expect(reached(asked(), 12, 13)).toBe(false);
  });

  it('stays shut for someone who jumps past pages they have not read, or turns back', () => {
    expect(reached(asked(), 3, 40)).toBe(false);
    expect(reached(asked(), 20, 13)).toBe(false);
  });
});

describe('the line over the pages', () => {
  it('says how many questions wait and where the next one comes', () => {
    expect(stripLine([asked()], 2)).toBe('Your teacher asks 1 question in this book. It comes at page 14.');
    expect(stripLine([asked(), asked({ id: 2, from_page: 20, to_page: 20 })], 2)).toBe('Your teacher asks 2 questions in this book. The next comes at page 14.');
  });

  it('counts what is left to answer once the pages are read, and says when all are answered', () => {
    expect(stripLine([asked({ skipped: true }), asked({ id: 2, answer: 'Rain' })], 30)).toBe('1 of 2 questions answered.');
    expect(stripLine([asked({ answer: 'Rain' })], 30)).toBe('You have answered every question in this book.');
  });
});

describe('the pages of a question', () => {
  it('are written as one page or a first and last', () => {
    expect(pagesOf('12')).toEqual({ from: 12, to: 12 });
    expect(pagesOf(' 12 – 14 ')).toEqual({ from: 12, to: 14 });
    expect(pagesOf('12-14')).toEqual({ from: 12, to: 14 });
    for (const bad of ['', '0', '14-12', 'twelve', '1.5']) expect(pagesOf(bad)).toBeNull();
    expect(pagesLabel(12, 12)).toBe('Page 12');
    expect(pagesLabel(12, 14)).toBe('Pages 12–14');
  });
});

describe("a teacher's questions before they are sent", () => {
  it('need words, and pages inside the book', () => {
    const d = { ...newDraft(3), question: 'Why?' };
    expect(d.pages).toBe('3');
    expect(problemWith([d], 30)).toBeNull();
    expect(problemWith([{ ...d, question: ' ' }], 30)).toBe('Write each question.');
    expect(problemWith([{ ...d, pages: 'x' }], 30)).toBe('Write the pages of each question, such as 12 or 12-14.');
    expect(problemWith([{ ...d, pages: '29-31' }], 30)).toBe('This book has 30 pages. Put each question inside it.');
  });

  it('go back with what was saved, and checked only when the teacher says so', () => {
    const [kept] = draftsFrom([saved({ to_check: true, answers: [{ learner: 5, name: 'Amina', answer: 'Rain', answered_at: '' }] })]);
    expect(kept).toMatchObject({ pages: '12-14', held: true, toCheck: true, checked: false });
    expect(inputFrom('abc', [kept, { ...newDraft(3), question: ' Why? ' }])).toEqual({
      edition: 'abc',
      questions: [
        { id: 1, from_page: 12, to_page: 14, quote: 'Topsoil', question: 'Why?', note: 'Roots.', checked: false },
        { from_page: 3, to_page: 3, quote: '', question: 'Why?', note: '', checked: false },
      ],
    });
  });
});
