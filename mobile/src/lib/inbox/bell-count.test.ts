import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from '@jest/globals';

// The school's home once drew its bell with a fixed 0 while the inbox held unread notices (audit A80).
describe('the bell on the home page', () => {
  it('counts what the inbox holds for every role that has one', () => {
    const page = readFileSync(join(__dirname, '../../app/(app)/index.tsx'), 'utf8');
    expect(page).not.toMatch(/notifications: \d/);
    expect(page.match(/notifications: unread\.data \?\? 0/g)).toHaveLength(2);
  });
});
