import { act, renderHook } from '@testing-library/react-native';

import { DOUBLE_PRESS_MS, newIdempotencyKey, useSubmit } from './use-submit';

/** A request the test finishes by hand, to hold one "in flight". */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

type Payment = { invoice: number; amount: number };

describe('useSubmit', () => {
  it('sends one request when pressed twice quickly, and ignores the second press', async () => {
    const pending = deferred<string>();
    const send = jest.fn((_input: Payment, _key: string) => pending.promise);
    const { result } = await renderHook(() => useSubmit(send));

    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    await act(async () => {
      first = result.current.submit({ invoice: 1, amount: 100 });
      second = result.current.submit({ invoice: 1, amount: 100 });
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.current.busy).toBe(true);
    await expect(second).resolves.toEqual({ status: 'ignored' });

    await act(async () => {
      pending.resolve('RCT-1');
      await first;
    });
    await expect(first).resolves.toEqual({ status: 'done', value: 'RCT-1' });
    expect(result.current.busy).toBe(false);
  });

  it('reuses the key when the same request is retried after a failure', async () => {
    const send = jest.fn<Promise<string>, [Payment, string]>().mockRejectedValueOnce(new Error('Network down')).mockResolvedValueOnce('RCT-2');
    const { result } = await renderHook(() => useSubmit(send));

    await act(async () => {
      await expect(result.current.submit({ invoice: 1, amount: 100 })).resolves.toEqual({ status: 'failed', error: new Error('Network down') });
    });
    expect(result.current.error?.message).toBe('Network down');
    await act(async () => {
      await result.current.submit({ invoice: 1, amount: 100 });
    });
    expect(send.mock.calls[1][1]).toBe(send.mock.calls[0][1]);
    expect(result.current.error).toBeNull();
  });

  it('uses a new key for a new intent: a changed request, or another one after a success', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(2_000_000);
    const send = jest.fn<Promise<string>, [Payment, string]>().mockRejectedValueOnce(new Error('Refused')).mockResolvedValue('ok');
    const { result } = await renderHook(() => useSubmit(send));

    await act(async () => {
      await result.current.submit({ invoice: 1, amount: 100 });
    });
    await act(async () => {
      await result.current.submit({ invoice: 1, amount: 90 });
    });
    now.mockReturnValue(2_000_000 + DOUBLE_PRESS_MS);
    await act(async () => {
      await result.current.submit({ invoice: 1, amount: 90 });
    });
    now.mockRestore();
    const keys = send.mock.calls.map((call) => call[1]);
    expect(new Set(keys).size).toBe(3);
    keys.forEach((key) => expect(key).toMatch(/^app-[a-z0-9]+-[a-z0-9]+$/));
  });

  it('runs the follow-up once after a success, inside the lock', async () => {
    const after = jest.fn(async () => undefined);
    const send = jest.fn(async (_input: Payment, _key: string) => 'RCT-3');
    const { result } = await renderHook(() => useSubmit(send, after));

    await act(async () => {
      await result.current.submit({ invoice: 2, amount: 5 });
    });
    expect(after).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledWith('RCT-3');
  });

  it('counts a save as done when the follow-up refresh fails, so the form is not pressed again', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(3_000_000);
    const after = jest.fn(async () => {
      throw new Error('Refresh failed');
    });
    const send = jest.fn(async (_input: Payment, _key: string) => 'RCT-4');
    const { result } = await renderHook(() => useSubmit(send, after));

    await act(async () => {
      await expect(result.current.submit({ invoice: 5, amount: 1 })).resolves.toEqual({ status: 'done', value: 'RCT-4' });
    });
    expect(result.current.error).toBeNull();
    await act(async () => {
      await expect(result.current.submit({ invoice: 5, amount: 1 })).resolves.toEqual({ status: 'ignored' });
    });
    expect(send).toHaveBeenCalledTimes(1);
    now.mockRestore();
  });

  it('ignores the second half of a double press that lands just after a fast success', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const send = jest.fn(async (_input: Payment, _key: string) => 'ok');
    const { result } = await renderHook(() => useSubmit(send));

    await act(async () => {
      await result.current.submit({ invoice: 3, amount: 1 });
    });
    now.mockReturnValue(1_000_000 + DOUBLE_PRESS_MS - 1);
    await act(async () => {
      await expect(result.current.submit({ invoice: 3, amount: 1 })).resolves.toEqual({ status: 'ignored' });
    });
    expect(send).toHaveBeenCalledTimes(1);

    now.mockReturnValue(1_000_000 + DOUBLE_PRESS_MS);
    await act(async () => {
      await result.current.submit({ invoice: 3, amount: 1 });
    });
    expect(send).toHaveBeenCalledTimes(2);
    now.mockRestore();
  });

  it('lets a retry follow a failure at once', async () => {
    const send = jest.fn<Promise<string>, [Payment, string]>().mockRejectedValueOnce(new Error('Network down')).mockResolvedValueOnce('ok');
    const { result } = await renderHook(() => useSubmit(send));

    await act(async () => {
      await result.current.submit({ invoice: 4, amount: 1 });
      await result.current.submit({ invoice: 4, amount: 1 });
    });
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe('newIdempotencyKey', () => {
  it('is different every time and fits the API (at most 100 characters)', () => {
    const keys = new Set(Array.from({ length: 50 }, () => newIdempotencyKey()));
    expect(keys.size).toBe(50);
    expect([...keys][0].length).toBeLessThanOrEqual(100);
  });
});
