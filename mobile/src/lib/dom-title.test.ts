/** A screen reader announces a web view by its page's title, which is the file's name until the page sets its own. */
import { readFileSync } from 'fs';

import { sourceFiles } from '../../test/shipped-files';

it('gives every web part inside the phone apps a name of its own', () => {
  const unnamed = sourceFiles().filter((f) => {
    const source = readFileSync(f, 'utf8');
    return /^'use dom'/.test(source) && !/useDomTitle\('[^']+'\)/.test(source);
  });
  expect(unnamed).toEqual([]);
});
