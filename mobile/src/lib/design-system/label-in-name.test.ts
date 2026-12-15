/// <reference types="node" />
/**
 * Spoken names hold the words on screen (WCAG 2.5.3 Label in Name), so a person using voice control
 * can say what they see. The Maple logo is a picture named "Maple Online School. Learning Without
 * Borders"; a link around it that sets its own label ("Maple home") hides the tagline drawn beside
 * it, so the link takes the logo's name instead.
 */
import fs from 'fs';
import path from 'path';

import { sourceFiles, SRC } from '../../../test/shipped-files';

/** How many lines above the logo its link's opening tag may start. */
const LINK_REACH = 6;

function logoLinksWithOwnLabel(): string[] {
  return sourceFiles().flatMap((file) => {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    return lines.flatMap((line, i) => {
      if (!line.includes('<MapleLogo')) return [];
      const above = lines.slice(Math.max(0, i - LINK_REACH), i).join('\n');
      const open = above.lastIndexOf('<Pressable');
      if (open < 0 || !/accessibilityRole="link"/.test(above.slice(open))) return [];
      return /accessibilityLabel=/.test(above.slice(open)) ? [`${path.relative(SRC, file)}:${i + 1}`] : [];
    });
  });
}

describe('label in name', () => {
  it('lets a link around the Maple logo take the logo’s own name', () => {
    expect(logoLinksWithOwnLabel()).toEqual([]);
  });
});
