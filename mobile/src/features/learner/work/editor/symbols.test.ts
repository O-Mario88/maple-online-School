import { parseRuns, plainRuns } from '@/lib/solution-text';

import { SYMBOLS } from './symbols';

test('there is a set for each science and Maths', () => {
  expect(SYMBOLS.map((s) => s.name)).toEqual(['Maths', 'Physics', 'Chemistry', 'Biology']);
});

describe.each(SYMBOLS.map((s) => [s.name, s] as const))('%s', (_name, subject) => {
  const all = subject.groups.flatMap((g) => g.keys);

  test('every key shows something, puts something in and is named', () => {
    for (const k of all) {
      expect(k.name.trim()).toBe(k.name);
      expect(k.name).not.toBe('');
      for (const text of [k.show, k.put ?? k.show]) {
        expect(plainRuns(parseRuns(text)).trim()).not.toBe('');
        // Every mark is read, so no learner is given a stray bracket.
        expect(plainRuns(parseRuns(text))).not.toMatch(/[_^\\]\{|frac/);
      }
    }
  });

  test('no key stands twice in a group', () => {
    for (const g of subject.groups) expect(new Set(g.keys.map((k) => k.show)).size).toBe(g.keys.length);
  });
});

test('the keys of a scientific calculator are all there', () => {
  const maths = SYMBOLS[0].groups.flatMap((g) => g.keys.map((k) => plainRuns(parseRuns(k.show))));
  for (const key of ['+', '−', '×', '÷', '±', '√', '∛', 'x²', 'x³', 'x⁻¹', 'sin', 'cos', 'tan', 'sin⁻¹', 'cos⁻¹', 'tan⁻¹', 'log', 'ln', 'π', 'e', '%', '!', '(', ')', '°', '∑', '∫']) {
    expect(maths).toContain(key);
  }
});
