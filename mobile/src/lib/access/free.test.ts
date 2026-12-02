import { FREE_LIMITS, freeAllows, freeLeft, noFreeUse, recordFree, weekOf } from './free';

/** A Wednesday. */
const DAY = '2026-11-18';
const opened = (path: string, ids: readonly (string | undefined)[], day = DAY) => ids.reduce((use, id) => recordFree(path, id, use, day), noFreeUse(day));

describe('the free plan', () => {
  test('5 video lessons and 10 past papers a month, 2 live classes a week', () => {
    expect(FREE_LIMITS).toEqual({ lesson: 5, live: 2, paper: 10 });
  });

  test('every book in the library, with no limit', () => {
    for (const book of ['p6-maths', 'our-uganda', 'read']) {
      expect(freeAllows(`/learn/library/${book}`, undefined, noFreeUse(DAY), DAY)).toBe(true);
    }
  });

  test('any five lessons open; a sixth new one does not', () => {
    const use = opened('/learn/lesson', ['l1', 'l2', 'l3', 'l4', 'l9']);
    expect(freeAllows('/learn/lesson', 'l6', use, DAY)).toBe(false);
    expect(freeLeft('lesson', use, DAY)).toBe(0);
  });

  test('a lesson already opened this month opens again', () => {
    const use = opened('/learn/lesson', ['l1', 'l2', 'l3', 'l4', 'l5']);
    expect(freeAllows('/learn/lesson', 'l2', use, DAY)).toBe(true);
  });

  test('two live classes a week; one already joined opens again', () => {
    const use = opened('/learn/live-room', ['algebra', 'genetics']);
    expect(freeAllows('/learn/live-room', 'algebra', use, DAY)).toBe(true);
    expect(freeAllows('/learn/live-room', 'poetry', use, DAY)).toBe(false);
    expect(freeLeft('live', use, DAY)).toBe(0);
  });

  test('ten past papers a month', () => {
    const use = opened('/learn/paper', ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9']);
    expect(freeLeft('paper', use, DAY)).toBe(1);
    expect(freeAllows('/learn/paper', 'p10', use, DAY)).toBe(true);
    expect(freeAllows('/learn/paper', 'p11', recordFree('/learn/paper', 'p10', use, DAY), DAY)).toBe(false);
  });

  test('a page that names nothing counts as one item of its kind', () => {
    const use = opened('/learn/live-room', [undefined, 'other']);
    expect(freeAllows('/learn/live-room', undefined, use, DAY)).toBe(true);
    expect(freeAllows('/learn/live-room', 'third', use, DAY)).toBe(false);
  });

  test('a week runs Monday to Sunday', () => {
    expect(weekOf('2026-11-16')).toBe('2026-11-16');
    expect(weekOf('2026-11-18')).toBe('2026-11-16');
    expect(weekOf('2026-11-22')).toBe('2026-11-16');
    expect(weekOf('2026-11-23')).toBe('2026-11-23');
    expect(weekOf('2026-03-01')).toBe('2026-02-23');
  });

  test('a new week starts live classes again, but not lessons', () => {
    const use = recordFree('/learn/lesson', 'l1', opened('/learn/live-room', ['algebra', 'genetics']), DAY);
    const monday = '2026-11-23';
    expect(freeLeft('live', use, monday)).toBe(2);
    expect(freeLeft('lesson', use, monday)).toBe(4);
  });

  test('a new month starts lessons and papers again', () => {
    const use = opened('/learn/lesson', ['l1', 'l2', 'l3', 'l4', 'l5'], '2026-10-30');
    expect(freeLeft('lesson', use, '2026-11-02')).toBe(5);
  });

  test('opening something past the allowance is not counted', () => {
    const use = opened('/learn/live-room', ['algebra', 'genetics', 'poetry']);
    expect(use.live).toEqual(['algebra', 'genetics']);
  });

  test('nothing else is on the free plan', () => {
    for (const path of ['/learn/course', '/learn/shorts', '/learn/squads/s1', '/teach/studio']) {
      expect(freeAllows(path, 'x3', noFreeUse(DAY), DAY)).toBe(false);
    }
  });
});
