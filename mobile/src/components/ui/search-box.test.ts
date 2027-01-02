/// <reference types="node" />
/**
 * A box to type in that has no padding of its own must be as tall as the frame around it. Otherwise an iPhone sizes it to
 * the line of type and cuts the bottom off g, p and y, as it did in the teacher's Resource Library (1 Jan 2027).
 */
import fs from 'fs';
import path from 'path';

import { sourceFiles, SRC } from '../../../test/shipped-files';

it('every bare box to type in fills its frame', () => {
  const cut = sourceFiles().flatMap((file) =>
    [...fs.readFileSync(file, 'utf8').matchAll(/\n {2}(\w*[iI]nput\w*): \{([^{}]*)\}/g)]
      .filter(([, , style]) => /paddingVertical: 0\b/.test(style) && !/\bheight:|minHeight|alignSelf/.test(style))
      .map(([, name]) => `${path.relative(SRC, file)} ${name}`),
  );
  expect(cut).toEqual([]);
});
