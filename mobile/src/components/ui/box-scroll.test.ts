/**
 * A scrolling part inside a box that is only given a greatest height must be as tall as what it holds (`flexShrink: 1`).
 * With `flex: 1` a browser draws it well, but an iPhone and an Android phone give it no height at all: on 1 January 2027
 * the Create Assignment form opened on a phone with its title and its buttons, and none of its boxes.
 */
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';

import { sourceFiles, SRC } from '../../../test/shipped-files';

/** Its page fills the phone; its `maxHeight` belongs to a sheet that holds no such part. */
const FULL_PAGES = ['features/learner/reader/LiveReader.tsx'];

function collapsing(source: string): string[] {
  if (!/maxHeight: '\d+%'/.test(source)) return [];
  const grows = new Set([...source.matchAll(/^\s+(\w+): \{[^}]*\bflex: 1\b[^}]*\}/gm)].map((m) => m[1]));
  return [...source.matchAll(/<(?:ScrollView|PageScroll|TypingScroll|FlatList)\b(?:[^<>]|=>)*?\sstyle=\{\[?\w+\.(\w+)/g)].map((m) => m[1]).filter((name) => grows.has(name));
}

it('no pop-up box gives its scrolling part a height a phone draws as nothing', () => {
  const wrong = sourceFiles()
    .filter((file) => file.endsWith('.tsx') && !FULL_PAGES.includes(relative(SRC, file)))
    .flatMap((file) => collapsing(readFileSync(file, 'utf8')).map((name) => `${relative(SRC, file)}: ${name}`));
  expect(wrong).toEqual([]);
});
