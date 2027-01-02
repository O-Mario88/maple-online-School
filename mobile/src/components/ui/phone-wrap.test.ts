/// <reference types="node" />
/**
 * Words that start at a width and may both grow and shrink need a least width too. The phones' layout engine starts the
 * only such item in a row at nothing (Yoga's singleFlexChild), so its row never wraps and the words are squeezed into a
 * thin column beside a button, though every browser wraps them. The teacher's Classes page did this (1 Jan 2027).
 */
import fs from 'fs';
import path from 'path';

import { sourceFiles, SRC } from '../../../test/shipped-files';

it('words that wrap in a browser wrap in the phone apps too', () => {
  const squeezed = sourceFiles().flatMap((file) =>
    [...fs.readFileSync(file, 'utf8').matchAll(/(\w+): \{([^{}]*)\}/g)]
      .filter(([, , style]) => /flexGrow: [1-9]/.test(style) && /flexShrink: 1/.test(style) && /flexBasis: (?:[1-9]\d*|[A-Z_]+)\b/.test(style))
      .filter(([, , style]) => !/minWidth: (?:[1-9]\d*|[A-Z_]+)\b/.test(style))
      .map(([, name]) => `${path.relative(SRC, file)} ${name}`),
  );
  expect(squeezed).toEqual([]);
});
