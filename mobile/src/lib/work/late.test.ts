import { lateBy } from './late';

it('says how late work came in by its largest unit, and nothing for work on time', () => {
  expect([0, 5, 60, 3599, 3600, 90_000, 172_800].map(lateBy)).toEqual(['', '1 minute', '1 minute', '59 minutes', '1 hour', '1 day', '2 days']);
});
