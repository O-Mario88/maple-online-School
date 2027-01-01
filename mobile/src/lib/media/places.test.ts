/** A learner's place in a video reaches Maple in order, and is tried again when it didn't get there. */
import { onlineManager } from '@tanstack/react-query';

import { keepPlace, type Place, type Sent, sentFrom } from './places';

const settle = () => jest.advanceTimersByTimeAsync(0);
const at = (seconds: number, finished = false): Place => ({ seconds, finished });
let sent: number[];
let n = 0;
let key = '';
const answers = (...list: Sent[]) => async (p: Place): Promise<Sent> => {
  sent.push(p.seconds);
  return list.shift() ?? 'kept';
};
const theirs = () => true;

beforeEach(() => {
  jest.useFakeTimers();
  sent = [];
  n += 1;
  key = `1.video.${n}`;
});
afterEach(() => jest.useRealTimers());

test('places go one at a time, and only the latest of those waiting', async () => {
  let arrive = () => undefined as void;
  const slow = (p: Place) => new Promise<Sent>((done) => {
    sent.push(p.seconds);
    arrive = () => done('kept');
  });
  keepPlace(key, at(15), slow, theirs);
  keepPlace(key, at(30), slow, theirs);
  keepPlace(key, at(12), slow, theirs);
  expect(sent).toEqual([15]);
  arrive();
  await settle();
  expect(sent).toEqual([15, 12]);
});

test('one that didn’t get through is tried again, and a newer one goes instead of it', async () => {
  keepPlace(key, at(15), answers('again'), theirs);
  await settle();
  await jest.advanceTimersByTimeAsync(2_000);
  expect(sent).toEqual([15, 15]);
  keepPlace(key, at(40), answers('again'), theirs);
  await settle();
  keepPlace(key, at(55), answers(), theirs);
  await jest.advanceTimersByTimeAsync(5_000);
  expect(sent).toEqual([15, 15, 40, 55]);
});

test('a place sent late says how long it was held, so Maple can keep a newer one from another device', async () => {
  const held: number[] = [];
  const list: Sent[] = ['again', 'again'];
  const send = async (_: Place, heldMs: number): Promise<Sent> => {
    held.push(heldMs);
    return list.shift() ?? 'kept';
  };
  keepPlace(key, at(15), send, theirs);
  await settle();
  await jest.advanceTimersByTimeAsync(2_000);
  await jest.advanceTimersByTimeAsync(10_000);
  expect(held).toEqual([0, 2_000, 12_000]);
  keepPlace(key, at(20), send, theirs);
  await settle();
  expect(held.at(-1)).toBe(0);
});

test('a place that only waited its turn is not late', async () => {
  const held: number[] = [];
  const slow = (_: Place, heldMs: number) => {
    held.push(heldMs);
    return new Promise<Sent>((done) => setTimeout(() => done('kept'), 3_000));
  };
  keepPlace(key, at(15), slow, theirs);
  await jest.advanceTimersByTimeAsync(1_000);
  keepPlace(key, at(9), slow, theirs);
  await jest.advanceTimersByTimeAsync(3_000);
  expect(held).toEqual([0, 0]);
});

test('reaching the end is not lost to a later place', async () => {
  keepPlace(key, at(60, true), answers('again'), theirs);
  await settle();
  keepPlace(key, at(5), answers(), theirs);
  await settle();
  expect(sent).toEqual([60, 60, 5]);
});

test('the connection coming back sends what was given up on', async () => {
  keepPlace(key, at(15), answers('again', 'again', 'again', 'again', 'again'), theirs);
  await jest.advanceTimersByTimeAsync(600_000);
  expect(sent).toHaveLength(5);
  onlineManager.setOnline(false);
  onlineManager.setOnline(true);
  await settle();
  expect(sent).toHaveLength(6);
});

test('nothing is sent for somebody who has signed out, and nothing again that Maple refused', async () => {
  let signedIn = true;
  keepPlace(key, at(15), answers('again'), () => signedIn);
  await settle();
  signedIn = false;
  await jest.advanceTimersByTimeAsync(600_000);
  expect(sent).toEqual([15]);
  keepPlace(`${key}b`, at(20), answers('refused'), theirs);
  await jest.advanceTimersByTimeAsync(600_000);
  expect(sent).toEqual([15, 20]);
});

test.each([[204, 'kept'], [404, 'refused'], [403, 'refused'], [401, 'again'], [503, 'again']])('an answer of %i is %s', (status, what) => expect(sentFrom(status)).toBe(what));
