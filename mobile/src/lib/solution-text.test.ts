import { type Block, hasWriting, parseRuns, parseSolution, plainRuns, type Run, writeSolution } from './solution-text';

describe('reading typed work (the same cases as api/internal/solutiontext)', () => {
  test('each kind of line', () => {
    const got = parseSolution('# Solution\n\n## 1. Model\nLet it be\n$$ 2x = 40\n• one\n1. first\n![The graph](graph)');
    expect(got.map((b) => b.kind)).toEqual(['title', 'heading', 'paragraph', 'equation', 'bullet', 'number', 'figure']);
    expect(got[3].runs).toEqual([{ text: '2x = 40', math: true }]);
    expect(got[5].label).toBe('1');
    expect(got[6]).toMatchObject({ figure: 'graph', alt: 'The graph' });
  });

  test.each<[string, string, Run[]]>([
    ['bold in a sentence', 'a **b** c', [{ text: 'a ' }, { text: 'b', bold: true }, { text: ' c' }]],
    ['italic and underline', '*a* __b__', [{ text: 'a', italic: true }, { text: ' ' }, { text: 'b', underline: true }]],
    ['maths', 'be $x$ m', [{ text: 'be ' }, { text: 'x', math: true }, { text: ' m' }]],
    ['raised and lowered', 'H_{2}O m^{2}', [{ text: 'H' }, { text: '2', sub: true }, { text: 'O m' }, { text: '2', sup: true }]],
    ['colour', '{red:hot}', [{ text: 'hot', colour: 'red' }]],
    ["a colour Maple doesn't keep", '{pink:hot}', [{ text: '{pink:hot}' }]],
    ['link', '[site](https://maple.ug/a)', [{ text: 'site', href: 'https://maple.ug/a' }]],
    ["a link that isn't a page", '[site](javascript:alert(1))', [{ text: '[site](javascript:alert(1))' }]],
    ['fraction', '\\frac{−b}{2a}', [{ num: [{ text: '−b' }], den: [{ text: '2a' }] }]],
    ['an unclosed mark is itself', '2 * 3 = 6', [{ text: '2 * 3 = 6' }]],
    ['escaped marks', '2\\*3\\*4 \\$5', [{ text: '2*3*4 $5' }]],
    ['marks inside marks', '**a {blue:b}**', [{ text: 'a ', bold: true }, { text: 'b', bold: true, colour: 'blue' }]],
  ])('%s', (_name, line, want) => {
    expect(parseRuns(line)).toEqual(want);
  });

  test('as words', () => {
    expect(plainRuns(parseRuns('$x = \\frac{−b + 1}{2a}$ is 100 m^{2} of H_{2}O'))).toBe('x = (−b + 1)/2a is 100 m² of H₂O');
  });

  // Compares the parse with one eight times as long rather than with a clock, so a busy machine slows both alike
  // and cannot fail it (audit D-10): reading in one pass takes about 8 times as long, a quadratic reader 64.
  test('long runs of unclosed marks read in one pass', () => {
    const marks = ['{red:', '**', '\\frac{', '[a]('];
    const SHORT = 1250;
    const LONGER = 8;
    const fastest = (repeat: number) => {
      const runs = [0, 1, 2].map(() => {
        const start = performance.now();
        for (const s of marks) parseSolution(s.repeat(repeat));
        return performance.now() - start;
      });
      return Math.max(Math.min(...runs), 1);
    };
    expect(fastest(SHORT * LONGER) / fastest(SHORT)).toBeLessThan(LONGER * 4);
  });
});

describe('keeping typed work', () => {
  test.each([
    '# Solution\n## 1. Model\nLet it be $x$ metres\n$$ x = \\frac{−b}{2a} = 10 m^{2}\n• one\n2. second\n![The graph](graph)',
    'a **b** *c* __d__ {red:e} [f](https://maple.ug)',
    '**a** {blue:**b**}',
    'H_{2}O and SO_{4}^{2−}',
    '$x^{2} + \\frac{1}{x}$',
  ])('what is written reads back the same: %s', (text) => {
    const blocks = parseSolution(text);
    expect(parseSolution(writeSolution(blocks))).toEqual(blocks);
  });

  test('a learner’s own marks stay as they typed them', () => {
    const typed: Block[] = [{ kind: 'paragraph', runs: [{ text: '2*3*4 = $24 {x} [a] _b_ \\frac{1}{2}' }] }];
    expect(parseSolution(writeSolution(typed))).toEqual(typed);
  });

  test('spaces at the end of a mark go outside it, and empty lines are dropped', () => {
    expect(writeSolution([{ kind: 'paragraph', runs: [{ text: 'a ', bold: true }, { text: 'b' }] }, { kind: 'paragraph', runs: [{ text: '  ' }] }])).toBe('**a** b');
  });
});

test('headings and pictures alone are not writing', () => {
  expect(hasWriting('# Solution\n## Workings\n![Graph](graph)')).toBe(false);
  expect(hasWriting('# Solution\nLet it be')).toBe(true);
});
