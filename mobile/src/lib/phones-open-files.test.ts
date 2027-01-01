/// <reference types="node" />
import fs from 'fs';
import path from 'path';

import { shippedFiles, SRC } from '../../test/shipped-files';

/** Teachers and schools work from phones: no page may send them to a computer to choose a file (1 Jan 2027). */
it('never tells someone on a phone to upload from the web', () => {
  const sending = shippedFiles().filter((file) => /(Maple|app|Command)('s)? (on the web|website)\b|works in the web app/.test(fs.readFileSync(path.join(SRC, file), 'utf8')));
  expect(sending).toEqual([]);
});

/** React Native can't put a file's bytes in a form, so every chosen file goes through addFile. */
it('puts every chosen file in its form the way each platform can send', () => {
  const byHand = shippedFiles().filter((file) => /append\([^)]*\.?\bblob, /.test(fs.readFileSync(path.join(SRC, file), 'utf8')) && file !== 'lib/form-file.ts');
  expect(byHand).toEqual([]);
});
