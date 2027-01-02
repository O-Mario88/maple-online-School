/// <reference types="node" />
/**
 * The phone apps' JavaScript engine doesn't have every newer function a browser has. A teacher's Study Squads page
 * crashed in the iPhone app on `toSorted`, while the same page worked in every browser (1 Jan 2027). Copy and sort, or
 * copy and reverse, instead.
 */
import fs from 'fs';
import path from 'path';

import { sourceFiles, SRC } from '../../test/shipped-files';

const MISSING = /\.(?:toSorted|toReversed|toSpliced|findLast|findLastIndex|replaceAll)\(|\b(?:Object|Map)\.groupBy\(/;

it('no page calls a function the phone apps lack', () => {
  const found = [...sourceFiles(), ...mockFiles()].flatMap((file) =>
    fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line, i) => (MISSING.test(line) ? [`${path.relative(SRC, file)}:${i + 1}`] : [])),
  );
  expect(found).toEqual([]);
});

/** The sample data runs in the phone's design build too. */
function mockFiles(): string[] {
  return fs
    .readdirSync(path.join(SRC, 'mock'), { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
    .map((name) => path.join(SRC, 'mock', name));
}
