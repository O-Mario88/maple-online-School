import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { bandOf, CARRY_ON_FROM, PRACTICE_FROM, READY_FROM } from './bands';

describe('the one set of bands', () => {
  test.each([
    [0, 'reteach'],
    [49, 'reteach'],
    [50, 'practice'],
    [69, 'practice'],
    [70, 'carry_on'],
    [79, 'carry_on'],
    [80, 'ready'],
    [null, 'unknown'],
  ] as const)('%s is %s', (percent, band) => {
    expect(bandOf(percent)).toBe(band);
  });

  test('the app and the server judge by the same marks', () => {
    const go = readFileSync(join(__dirname, '../../../api/internal/bands/bands.go'), 'utf8');
    const mark = (name: string) => Number(new RegExp(`${name}\\s*=\\s*([\\d.]+)`).exec(go)?.[1]);
    expect([mark('ReadyFrom'), mark('CarryOnFrom'), mark('PracticeFrom')]).toEqual([READY_FROM, CARRY_ON_FROM, PRACTICE_FROM]);
  });
});
