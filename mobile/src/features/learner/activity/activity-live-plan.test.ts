/** A plan's unseen checks, as the Follow-up tab draws them before their days. */
import { type LearnerPlan, type LearnerPlanItem, planItemsOf } from './activity-live-plan';

const NOW = new Date('2027-01-01T09:00:00Z');
const item = (over: Partial<LearnerPlanItem>): LearnerPlanItem => ({ kind: 'task', title: '', on: '2027-01-04', status: 'scheduled', minutes: 80, target: '', study: null, ...over });
const plan = (...items: LearnerPlanItem[]): LearnerPlan => ({ message: '', skill: null, items });

test('the check and the second check are each listed with their day, never by name', () => {
  const drawn = planItemsOf('class-1', plan(item({}), item({ on: '2027-01-18' })), NOW);
  expect(drawn.map((i) => [i.title, i.state, i.lockedText])).toEqual([
    ['Independent check', 'locked', 'Opens on 4 Jan'],
    ['Second independent check', 'locked', 'Opens on 18 Jan'],
  ]);
  expect(new Set(drawn.map((i) => i.id)).size).toBe(2);
});

test('once the first has opened, the second still says it is the second', () => {
  const drawn = planItemsOf('class-1', plan(item({ title: 'Sharing the harvest', target: '12' }), item({ kind: 'retention', on: '2027-01-18', minutes: null })), NOW);
  expect(drawn.map((i) => i.title)).toEqual(['Second independent check']);
});
