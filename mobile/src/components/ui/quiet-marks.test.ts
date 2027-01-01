/// <reference types="node" />
/**
 * A mark drawn only to separate words, such as the slash in a breadcrumb, is hidden from screen readers. TalkBack made a
 * stop at each one and read out "Slash" between the names of the pages (heard on 1 Jan 2027).
 */
import fs from 'fs';
import path from 'path';

import { sourceFiles, SRC } from '../../../test/shipped-files';

// The key that opens the search is a slash, and is meant to be read.
const MEANT = ['components/ui/controls.tsx'];

it('a screen reader is not made to stop at a separator', () => {
  const read = sourceFiles()
    .filter((file) => !MEANT.includes(path.relative(SRC, file)))
    .flatMap((file) => [...fs.readFileSync(file, 'utf8').matchAll(/(<View aria-hidden>\s*)?<(?:Text|Type)([^>]*)>[·•/|›»→]<\/(?:Text|Type)>/g)].filter(([, within, props]) => !within && !props.includes('aria-hidden')).map(([mark]) => `${path.relative(SRC, file)} ${mark}`));
  expect(read).toEqual([]);
});

it('initials drawn in place of a photo are not read before the name', () => {
  const read = sourceFiles().flatMap((file) =>
    [...fs.readFileSync(file, 'utf8').matchAll(/<Text((?:[^>{]|\{(?:[^{}]|\{[^{}]*\})*\})*)>\s*\{(?:initials?(?:Of)?\(|name(?:\.trim\(\))?\.(?:charAt|slice)\(0)/g)]
      .filter(([, props]) => !props.includes('aria-hidden'))
      .map(([mark]) => `${path.relative(SRC, file)} ${mark}`),
  );
  expect(read).toEqual([]);
});
