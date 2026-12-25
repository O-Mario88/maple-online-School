import { contentsTree, definitionsFrom, lookupWord, pageAt, pagesNear, scrollFor, searchPages, selectionBoxes, shareLink, speechChunks } from './reader-view';

describe('where the learner is in a book that scrolls', () => {
  // Three pages of 1000px with a 16px gap between them.
  const tops = [0, 1016, 2032];
  const height = 1000;

  it('is the page under the reading line a third of the way down the screen, and how far into it', () => {
    expect(pageAt(tops, height, 0, 900)).toEqual({ page: 1, offset: 0.3 });
    expect(pageAt(tops, height, 1016, 900)).toEqual({ page: 2, offset: 0.3 });
    expect(pageAt(tops, height, 2400, 900)).toEqual({ page: 3, offset: 0.668 });
  });

  it('stays on the page above while the reading line is in the gap', () => {
    expect(pageAt(tops, height, 710, 900).page).toBe(1);
  });

  it('scrolls back to a page and the place in it the learner left', () => {
    expect(scrollFor(tops, height, { page: 2, offset: 0.5 }, 900)).toBe(1216);
    expect(scrollFor(tops, height, { page: 1, offset: 0 }, 900)).toBe(0);
    expect(scrollFor(tops, height, { page: 9, offset: 0 }, 900)).toBe(2032 - 300);
  });

  it('says the page it was sent to on every screen height, though a scroll position is a whole number', () => {
    for (let viewport = 600; viewport < 640; viewport += 1) {
      for (const page of [2, 3]) expect(pageAt(tops, height, scrollFor(tops, height, { page, offset: 0 }, viewport), viewport)).toEqual({ page, offset: 0 });
    }
  });

  it('draws only the pages within a screen of what is showing', () => {
    expect(pagesNear(tops, height, 0, 900)).toEqual([1, 2]);
    expect(pagesNear(tops, height, 2032, 900)).toEqual([2, 3]);
    expect(pagesNear([], height, 0, 900)).toEqual([1, 0]);
  });
});

describe('a highlight drawn from what the learner selected', () => {
  const page = { left: 100, top: 50, width: 800, height: 1000 };

  it('measures each line in fractions of the page, so it redraws at any zoom', () => {
    expect(selectionBoxes([{ left: 180, top: 250, width: 400, height: 20 }], page)).toEqual([[0.1, 0.2, 0.5, 0.02]]);
  });

  it('joins the boxes the browser gives for one line and drops slivers', () => {
    const boxes = selectionBoxes(
      [
        { left: 180, top: 250, width: 100, height: 20 },
        { left: 280, top: 251, width: 200, height: 19 },
        { left: 180, top: 280, width: 0.2, height: 20 },
      ],
      page,
    );
    expect(boxes).toEqual([[0.1, 0.2, 0.375, 0.02]]);
  });

  it('keeps every box on the page', () => {
    expect(selectionBoxes([{ left: 50, top: 1040, width: 2000, height: 40 }], page)).toEqual([[0, 0.99, 1, 0.01]]);
  });
});

describe('search within the book', () => {
  const pages = ['Unit 2 Fractions and Decimals', 'A decimal point separates the whole number from the part that is less than one.', '', 'Decimals and fractions'];

  it('finds every page with the words, ignoring case, with the words in context', () => {
    expect(searchPages(pages, 'decimal')).toEqual([
      { page: 1, count: 1, snippet: 'Unit 2 Fractions and Decimals' },
      { page: 2, count: 1, snippet: 'A decimal point separates the whole number from the part…' },
      { page: 4, count: 1, snippet: 'Decimals and fractions' },
    ]);
  });

  it('looks for nothing until there are two letters', () => {
    expect(searchPages(pages, ' d ')).toEqual([]);
  });

  it('counts the times the words are on a page', () => {
    expect(searchPages(['one two one one'], 'one')[0].count).toBe(3);
  });
});

describe('the book’s contents as units that open and close', () => {
  it('puts each chapter under its unit', () => {
    const tree = contentsTree([
      { title: 'Numbers', page: 1, depth: 0 },
      { title: 'Place value', page: 2, depth: 1 },
      { title: 'Fractions', page: 16, depth: 0 },
      { title: 'Equivalent fractions', page: 22, depth: 1 },
      { title: 'Comparing fractions', page: 28, depth: 1 },
    ]);
    expect(tree.map((u) => [u.number, u.title, u.chapters.map((c) => `${c.number} ${c.title} ${c.page}`)])).toEqual([
      ['1', 'Numbers', ['1.1 Place value 2']],
      ['2', 'Fractions', ['2.1 Equivalent fractions 22', '2.2 Comparing fractions 28']],
    ]);
  });

  it('knows the last page of each unit, so the unit being read opens', () => {
    const tree = contentsTree([
      { title: 'Numbers', page: 1, depth: 0 },
      { title: 'Fractions', page: 16, depth: 0 },
      { title: 'Equivalent fractions', page: 22, depth: 1 },
    ]);
    expect(tree[0].last).toBe(15);
    expect(tree[1].last).toBe(Infinity);
  });
});

describe('the dictionary', () => {
  it('looks up one word, without the punctuation around it', () => {
    expect(lookupWord(' decimal, ')).toBe('decimal');
    expect(lookupWord('“Fractions”')).toBe('fractions');
    expect(lookupWord('whole number')).toBeNull();
    expect(lookupWord('3.7')).toBeNull();
  });

  it('reads the open dictionary’s answer as meanings by part of speech', () => {
    const answer = [
      {
        word: 'decimal',
        phonetic: '/ˈdɛsɪməl/',
        meanings: [
          { partOfSpeech: 'noun', definitions: [{ definition: 'A number written in the decimal system.', example: '0.7 is a decimal' }, { definition: 'Second.' }] },
          { partOfSpeech: 'adjective', definitions: [{ definition: 'Relating to the number ten.' }] },
        ],
      },
    ];
    expect(definitionsFrom(answer)).toEqual({
      word: 'decimal',
      phonetic: '/ˈdɛsɪməl/',
      senses: [
        { part: 'noun', definitions: ['A number written in the decimal system.', 'Second.'], example: '0.7 is a decimal' },
        { part: 'adjective', definitions: ['Relating to the number ten.'], example: null },
      ],
    });
    expect(definitionsFrom({ title: 'No Definitions Found' })).toBeNull();
  });
});

describe('sharing a book', () => {
  it('shares only the book’s Maple link', () => {
    expect(shareLink('https://app.example.org/', 'abc')).toBe('https://app.example.org/learn/library/abc');
    expect(shareLink('', 'abc')).toBeNull();
  });
});

describe('reading aloud', () => {
  it('speaks a sentence or so at a time, never more than the browser keeps up with', () => {
    const text = 'A decimal has a point. It separates the whole number from the part less than one! Is 0.5 a half?';
    expect(speechChunks(text, 60)).toEqual(['A decimal has a point.', 'It separates the whole number from the part less than one!', 'Is 0.5 a half?']);
    expect(speechChunks('Short one. Short two.', 60)).toEqual(['Short one. Short two.']);
  });

  it('breaks a long sentence between words', () => {
    expect(speechChunks('one two three four five six', 10)).toEqual(['one two', 'three four', 'five six']);
    expect(speechChunks('   ', 10)).toEqual([]);
  });
});
