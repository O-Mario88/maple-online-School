import { currentToast, subscribeToast, toast, TOAST_MS, toastMs } from './toast';

describe('toast', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('tells listeners about a new message, then clears it', () => {
    const seen: (string | null)[] = [];
    const stop = subscribeToast(() => seen.push(currentToast()));
    toast('Saved');
    expect(currentToast()).toBe('Saved');
    jest.advanceTimersByTime(TOAST_MS);
    expect(currentToast()).toBeNull();
    expect(seen).toEqual(['Saved', null]);
    stop();
  });

  it('keeps a newer message showing when an older one times out', () => {
    toast('First');
    jest.advanceTimersByTime(TOAST_MS - 100);
    toast('Second');
    jest.advanceTimersByTime(200);
    expect(currentToast()).toBe('Second');
    jest.advanceTimersByTime(TOAST_MS);
    expect(currentToast()).toBeNull();
  });

  it('keeps a long message until it can be read', () => {
    const long = 'Marks are still to come in English and Mathematics. Every learner needs a mark in every subject they take before moderation is signed off.';
    toast(long);
    jest.advanceTimersByTime(7000);
    expect(currentToast()).toBe(long);
    jest.advanceTimersByTime(toastMs(long));
    expect(currentToast()).toBeNull();
    expect(toastMs('Saved')).toBe(TOAST_MS);
    expect(toastMs('word '.repeat(200))).toBe(10_000);
  });
});
