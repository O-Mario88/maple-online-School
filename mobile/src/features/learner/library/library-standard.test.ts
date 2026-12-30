/// <reference types="node" />
/**
 * Edwin's standard (30 Dec 2026): the library he approved on 30 Dec is the one library interface. Every role and every
 * build reaches it through /learn/library, which draws LibraryPage; no other screen draws a second library of its own.
 */
import fs from 'fs';
import path from 'path';

import { sourceFiles } from '../../../../test/shipped-files';

const ROUTE = path.join(__dirname, '../../../app/(app)/learn/library/index.tsx');

describe('the standard library interface', () => {
  it('is what /learn/library draws, on the API and in the design build', () => {
    const route = fs.readFileSync(ROUTE, 'utf8');
    expect(route).toMatch(/import \{[^}]*\bLibraryPage\b[^}]*\} from '@\/features\/learner\/library\/explore\/LibraryPage'/);
    expect(route.match(/<LibraryPage\b/g)).toHaveLength(1);
    expect(route).not.toMatch(/LiveLibrary\b|LibraryView\b/);
  });

  it('is drawn by no other screen, so every link to the library lands on it', () => {
    const others = sourceFiles()
      .filter((f) => !f.endsWith(path.join('library', 'index.tsx')) && !f.endsWith('LibraryPage.tsx'))
      .filter((f) => /<LibraryPage\b|from '@\/features\/learner\/library\/explore\/LibraryPage'/.test(fs.readFileSync(f, 'utf8')));
    expect(others.map((f) => f.slice(f.indexOf('src/')))).toEqual([]);
  });
});
