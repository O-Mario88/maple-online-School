import { createSaver } from './draft-saver';

const told = jest.fn();
const states = () => told.mock.calls.map(([state]) => state);
const settle = async () => {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
};

beforeEach(() => {
  jest.useFakeTimers();
  told.mockClear();
});
afterEach(() => jest.useRealTimers());

it('saves the newest words once the teacher pauses', async () => {
  const send = jest.fn(async () => undefined);
  const saver = createSaver<string>({ wait: 1000, send, tell: told });
  saver.changed('S');
  jest.advanceTimersByTime(900);
  saver.changed('Soil');
  jest.advanceTimersByTime(900);
  expect(send).not.toHaveBeenCalled();
  jest.advanceTimersByTime(100);
  await settle();
  expect(send.mock.calls).toEqual([['Soil']]);
  expect(states()).toEqual(['changed', 'changed', 'saving', 'saved']);
});

it('never runs two saves at once, so a new activity is made once', async () => {
  let done: () => void = () => undefined;
  const send = jest.fn((_job: string) => new Promise<void>((resolve) => (done = resolve)));
  const saver = createSaver<string>({ wait: 1000, send, tell: told });
  saver.changed('one');
  jest.advanceTimersByTime(1000);
  await settle();
  saver.changed('two');
  jest.advanceTimersByTime(1000);
  await settle();
  expect(send).toHaveBeenCalledTimes(1);
  done();
  await settle();
  expect(send.mock.calls).toEqual([['one'], ['two']]);
  expect(states()).not.toContain('saved');
  done();
  await settle();
  expect(states().at(-1)).toBe('saved');
});

it('keeps words that failed to save and says why', async () => {
  const send = jest.fn().mockRejectedValueOnce(new Error('Name each task.')).mockResolvedValue(undefined);
  const saver = createSaver<string>({ wait: 1000, send, tell: told });
  saver.changed('one');
  await saver.flush();
  expect(told).toHaveBeenLastCalledWith('failed', 'Name each task.');
  await saver.flush();
  expect(send).toHaveBeenLastCalledWith('one');
  expect(told).toHaveBeenLastCalledWith('saved', null);
});

it('publishes after a save already under way, and hands back a refusal', async () => {
  const order: string[] = [];
  const saver = createSaver<string>({ wait: 1000, send: async (j) => void order.push(j), tell: told });
  saver.changed('draft');
  const saving = saver.flush();
  await saver.now(async () => void order.push('publish'));
  await saving;
  expect(order).toEqual(['draft', 'publish']);
  await expect(saver.now(() => Promise.reject(new Error('No.')))).rejects.toThrow('No.');
  expect(states().at(-1)).toBe('changed');
});
