/**
 * Closing or reloading the tab is a way out of a lesson too. A browser drops an ordinary request with its page, so the
 * last place is sent as one that outlives it (web retest, 1 January 2027: up to ten seconds were lost).
 */
import fs from 'fs';
import path from 'path';

import { withLearnerContext } from '@/lib/learner-context';

const code = (file: string) => fs.readFileSync(path.join(__dirname, file), 'utf8');

test.each(['lesson-api.ts', 'teacher-lesson-api.ts'])('%s sends the place as a request that outlives the page', (file) => {
  const put = code(file).split('\n').filter((line) => line.includes('/progress/') && line.includes('api.PUT'));
  expect(put).toHaveLength(1);
  expect(put[0]).toContain('keepalive: true');
});

test('naming the learner’s own study on a request keeps it one that outlives the page', () => {
  const request = new Request('http://maple.test/place', { method: 'PUT', body: '{}', keepalive: true });
  expect(withLearnerContext(request, 'school').keepalive).toBe(true);
});
