/// <reference types="node" />
/** On 1 January, before the year's first expense, the Expenses page said "NaN%" paid and "Infinity%" owed. */
import fs from 'fs';
import path from 'path';

import { SRC, sourceFiles } from '../../../../test/shipped-files';

import { sharePercent } from './share';

it('says a share of a total to one decimal place', () => {
  expect(sharePercent(81.4, 100)).toBe('81.4%');
  expect(sharePercent(1, 3)).toBe('33.3%');
});

it('says 0.0% while there is no total to take a share of', () => {
  expect(sharePercent(0, 0)).toBe('0.0%');
  expect(sharePercent(324_600_000, 0)).toBe('0.0%');
});

it('is how Command words every share, so none divides by nothing', () => {
  const bare = sourceFiles()
    .filter((file) => file.includes(`${path.sep}command${path.sep}`) && !/logic.(share|overview)\.ts$/.test(file))
    .flatMap((file) =>
      fs
        .readFileSync(file, 'utf8')
        .split('\n')
        .map((line, i) => ({ line, at: `${path.relative(SRC, file)}:${i + 1}` })),
    )
    .filter(({ line }) => /\(\([\w.]+ \/ [\w.]+\) \* 100\)\.toFixed\(1\)/.test(line) && !/\?/.test(line.split('* 100')[0].split('${').pop() ?? ''))
    .map(({ at }) => at);
  expect(bare).toEqual([]);
});
