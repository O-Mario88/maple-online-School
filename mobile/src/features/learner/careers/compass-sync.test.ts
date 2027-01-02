/** Two devices and a dropped connection: what the learner did here and elsewhere is all kept. */
import { mineOf } from './compass-data';
import { baseFor, compassKept, compassServed } from './compass-sync';
import { addAction, savesNow, seedSaves } from './saved';

jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('@/lib/api/client', () => ({ API_URL: 'http://localhost' }));

const step = (id: string) => ({ id, text: `Step ${id}`, due: '2027-02-01', done: false });
const page = () => mineOf({ answers: { interests: [], strengths: [], environments: [] }, preferences: {}, viewed: [], saves: savesNow() });
const steps = () => savesNow().actions.map((a) => a.id);

/** A page opened with one step in it. */
function opened(owner: string) {
  seedSaves({ careers: [], programs: [], actions: [step('a1')] }, owner);
  const served = page();
  compassServed(owner, served);
  return served;
}

test('a change goes with the copy it started from, and nothing is sent when nothing changed', () => {
  const served = opened('sync-1');
  expect(baseFor('sync-1', page())).toBeNull();
  addAction(step('a2'));
  expect(baseFor('sync-1', page())).toEqual({ base: served });
  compassKept('sync-1', page());
  expect(baseFor('sync-1', page())).toBeNull();
});

test('a step added on another device appears, and is not sent back as a change', () => {
  const served = opened('sync-2');
  compassServed('sync-2', { ...served, actions: [step('a1'), step('b1')] });
  expect(steps()).toEqual(['a1', 'b1']);
  expect(baseFor('sync-2', page())).toBeNull();
});

test('a change that has not been saved stays when the server is read again', () => {
  const served = opened('sync-3');
  addAction(step('a2'));
  compassServed('sync-3', { ...served, actions: [step('a1'), step('b1')] });
  expect(steps()).toEqual(['a1', 'a2']);
  // It is still told apart from what the other device added.
  expect(baseFor('sync-3', page())).toEqual({ base: served });
});

test('one learner’s copy is never the start of another’s change', () => {
  opened('sync-4');
  expect(baseFor('sync-5', page())).toEqual({});
});
