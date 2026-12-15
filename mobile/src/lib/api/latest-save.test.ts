import { latestSave } from './latest-save';

const deferred = () => {
  let resolve!: () => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('latestSave', () => {
  test('sends a change straight away', async () => {
    const sent: number[] = [];
    const save = latestSave(async (x: number) => void sent.push(x), jest.fn());
    save(1);
    await flush();
    expect(sent).toEqual([1]);
  });

  test('one save at a time, and only the newest change waits', async () => {
    const calls: { x: number; d: ReturnType<typeof deferred> }[] = [];
    const save = latestSave((x: number) => {
      const d = deferred();
      calls.push({ x, d });
      return d.promise;
    }, jest.fn());
    save(1);
    save(2);
    save(3);
    expect(calls.map((c) => c.x)).toEqual([1]);
    calls[0].d.resolve();
    await flush();
    expect(calls.map((c) => c.x)).toEqual([1, 3]);
    calls[1].d.resolve();
    await flush();
    expect(calls).toHaveLength(2);
  });

  test('a failed save is reported, and later changes still go', async () => {
    const onError = jest.fn();
    const calls: { x: number; d: ReturnType<typeof deferred> }[] = [];
    const save = latestSave((x: number) => {
      const d = deferred();
      calls.push({ x, d });
      return d.promise;
    }, onError);
    save(1);
    save(2);
    calls[0].d.reject(new Error('offline'));
    await flush();
    expect(onError).toHaveBeenCalledWith(new Error('offline'));
    expect(calls.map((c) => c.x)).toEqual([1, 2]);
  });
});
