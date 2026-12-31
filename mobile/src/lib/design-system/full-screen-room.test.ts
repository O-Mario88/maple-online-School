/// <reference types="node" />
/**
 * A pop-up that fills the screen reaches under the iPhone's clock, camera and home bar. The phone menu's Close button
 * sat behind the camera (25 Dec 2026): the library's SafeAreaView measures nothing inside a pop-up, and a page inside
 * the shell is told the top is already covered. A full-screen pop-up measures the window itself with WindowArea.
 */
import fs from 'fs';
import path from 'path';

import { sourceFiles, SRC } from '../../../test/shipped-files';

/** See-through pop-ups whose own box runs the full height. */
const FULL_HEIGHT = ['components/shell/LearnerChrome.tsx'];

const files = sourceFiles()
  .map((file) => ({ name: path.relative(SRC, file), text: fs.readFileSync(file, 'utf8') }))
  .filter(({ text }) => /import \{[^}]*\bModal\b[^}]*\} from 'react-native'/.test(text));

test('a pop-up that fills the screen keeps clear of the clock, the camera and the home bar', () => {
  const full = files.filter(({ name, text }) => FULL_HEIGHT.includes(name) || [...text.matchAll(/<Modal\b((?:[^<>]|=>)*?)>/g)].some(([, props]) => !/\btransparent\b/.test(props)));
  expect(full.length).toBeGreaterThan(3);
  expect(full.filter(({ text }) => !text.includes('<WindowArea')).map((f) => f.name)).toEqual([]);
});

test('no pop-up relies on SafeAreaView, which measures nothing there', () => {
  expect(files.filter(({ text }) => text.includes('<SafeAreaView')).map((f) => f.name)).toEqual([]);
});
