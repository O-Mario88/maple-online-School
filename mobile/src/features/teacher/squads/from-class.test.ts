/** The squads a live class is shared into, and what the teacher may change before they open. */
import { type ClassOffer, moderates, named, offerLine, OUT, placed, type Sharing, sharingProblem, toOpen } from './from-class';

const people = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ id: String(from + i), name: `Learner ${from + i}` }));
const offer: ClassOffer = { session: '9', title: 'Percentages in the market', when: 'Today, 10:00 AM', hasTopic: true, questions: [], groups: [people(1, 12), people(13, 11)] };
const start: Sharing = { squads: offer.groups, out: [] };

it('says when the class was, who came and how many squads are ready', () => {
  expect(offerLine(offer)).toBe('Today, 10:00 AM · 23 learners came · 2 squads ready');
  expect(offerLine({ ...offer, groups: [people(1, 2)] })).toBe('Today, 10:00 AM · 2 learners came · 1 squad ready');
});

it('moves a learner to another squad or to none, and back, and keeps each once', () => {
  const [liam] = offer.groups[0];
  const moved = placed(start, liam, '1');
  expect(moved.squads.map((g) => g.length)).toEqual([11, 12]);
  const left = placed(moved, liam, OUT);
  expect([left.squads.map((g) => g.length), left.out]).toEqual([[11, 11], [liam]]);
  const back = placed(left, liam, '0');
  expect([back.squads.map((g) => g.length), back.out]).toEqual([[12, 11], []]);
});

it('does not make a squad everybody left, and says which is too small or too full', () => {
  const pair: Sharing = { squads: [people(1, 2), people(3, 2)], out: [] };
  const one = placed(pair, pair.squads[1][0], '0');
  expect(sharingProblem(one)).toBe('Squad 2 needs at least 2 learners.');
  const joined = placed(one, pair.squads[1][1], '0');
  expect([sharingProblem(joined), toOpen(joined).length]).toEqual(['', 1]);
  expect(sharingProblem(placed(start, offer.groups[1][0], '0'))).toBe('Squad 1 has more than 12 learners.');
  expect(sharingProblem({ squads: [[]], out: people(1, 2) })).toBe('Put at least 2 learners in a squad.');
});

it('names the first four, and who moderates', () => {
  expect(named(people(1, 12))).toEqual(['Learner 1', 'Learner 2', 'Learner 3', 'Learner 4', 'and 8 more']);
  expect(named(people(1, 4))).toHaveLength(4);
  expect([1, 2, 3].map((n) => moderates(n).split('.')[0])).toEqual(['You moderate the squad', 'You moderate both squads', 'You moderate all 3 squads']);
});
