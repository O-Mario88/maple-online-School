/// <reference types="node" />
/**
 * React Native pins its iPhone switch to the top of its row, so it sat above the words it belongs to. Every switch is
 * Maple's own, which keeps to its row's own alignment as it does in a browser (2 Jan 2027).
 */
import fs from 'fs';
import path from 'path';

import { sourceFiles, SRC } from '../../../test/shipped-files';

it("every switch is Maple's own, so it lines up with its words on an iPhone", () => {
  const plain = sourceFiles()
    .filter((file) => !file.endsWith(path.join('ui', 'switch.tsx')))
    .filter((file) => [...fs.readFileSync(file, 'utf8').matchAll(/import \{([^}]*)\} from 'react-native'/g)].some(([, names]) => /\bSwitch\b/.test(names)))
    .map((file) => path.relative(SRC, file));
  expect(plain).toEqual([]);
});
