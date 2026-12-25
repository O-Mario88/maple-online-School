/// <reference types="node" />
/**
 * D-43: "/learn" has no page, so a control that goes there opens "Page not found". The learner's home is "/".
 */
import fs from 'fs';

import { sourceFiles } from '../../../../test/shipped-files';

describe('links to the learner area', () => {
  it('never go to /learn itself, which has no page', () => {
    const offenders = sourceFiles().filter((f) => /(push|replace|href)\s*[(=:]\s*\{?\s*['"`]\/learn['"`]/.test(fs.readFileSync(f, 'utf8')));
    expect(offenders.map((f) => f.slice(f.indexOf('src/')))).toEqual([]);
  });
});
