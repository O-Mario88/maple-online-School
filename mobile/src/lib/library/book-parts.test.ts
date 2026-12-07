import { CHAPTER_PARTS, GUIDE_PARTS, WHOLE_BOOK_PARTS, needsParts, partsInput, partsProblem, partsProgress, togglePart } from './book-parts';

const allChapter = CHAPTER_PARTS.map((p) => p.key);
const allGuide = GUIDE_PARTS.map((p) => p.key);

describe('needsParts', () => {
  it('asks a learner’s book or teacher’s guide for all of Maple for its parts', () => {
    expect(needsParts('global', 'textbook')).toBe(true);
    expect(needsParts('global', 'teacher_guide')).toBe(true);
  });

  it('leaves a school’s own books, drafts and other types alone', () => {
    expect(needsParts('institution', 'textbook')).toBe(false);
    expect(needsParts('private', 'teacher_guide')).toBe(false);
    expect(needsParts('global', 'notes')).toBe(false);
  });
});

describe('togglePart', () => {
  it('adds and removes a part without changing the list it was given', () => {
    const before = ['key_words' as const];
    const added = togglePart(before, 'summary');
    expect(added).toEqual(['key_words', 'summary']);
    expect(togglePart(added, 'key_words')).toEqual(['summary']);
    expect(before).toEqual(['key_words']);
  });
});

describe('partsProblem', () => {
  it('names the parts a learner’s book chapter has not confirmed', () => {
    expect(partsProblem('global', 'textbook', allChapter.filter((k) => k !== 'key_words' && k !== 'summary'))).toBe(
      'Confirm the learner’s book chapter holds its key words and summary before submitting it.',
    );
  });

  it('is satisfied once every chapter part is confirmed, whatever the whole book adds', () => {
    expect(partsProblem('global', 'textbook', allChapter)).toBeNull();
    expect(partsProblem('global', 'textbook', [...allChapter, 'glossary'])).toBeNull();
  });

  it('asks a guide for its own parts', () => {
    expect(partsProblem('global', 'teacher_guide', allChapter)).toMatch(/^Confirm the teacher’s guide chapter holds its background, /);
    expect(partsProblem('global', 'teacher_guide', allGuide)).toBeNull();
  });

  it('asks nothing of an item that needs no parts', () => {
    expect(partsProblem('institution', 'textbook', [])).toBeNull();
  });
});

describe('partsProgress', () => {
  it('counts the required parts confirmed, leaving out the whole book’s', () => {
    expect(partsProgress('textbook', ['key_words', 'glossary'])).toEqual({ done: 1, of: CHAPTER_PARTS.length });
    expect(partsProgress('teacher_guide', allGuide)).toEqual({ done: GUIDE_PARTS.length, of: GUIDE_PARTS.length });
  });
});

describe('partsInput', () => {
  it('sends a chapter’s parts in the book’s order and only the ones its type holds', () => {
    expect(partsInput('global', 'textbook', ['summary', 'glossary', 'answers', 'key_words'], 'b1')).toEqual({ parts: ['key_words', 'summary', 'glossary'] });
  });

  it('sends a guide’s learner’s book, or null to clear it', () => {
    expect(partsInput('global', 'teacher_guide', ['answers'], 'b1')).toEqual({ parts: ['answers'], companion_book: 'b1' });
    expect(partsInput('global', 'teacher_guide', [], null)).toEqual({ parts: [], companion_book: null });
  });

  it('sends nothing for an item that needs no parts', () => {
    expect(partsInput('private', 'textbook', allChapter, null)).toEqual({});
  });

  it('lists the whole book’s parts a learner’s book may add', () => {
    expect(WHOLE_BOOK_PARTS.map((p) => p.key)).toEqual(['front_matter', 'glossary', 'index', 'references']);
  });
});
