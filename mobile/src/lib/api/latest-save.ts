/**
 * Saves a whole state that keeps changing (a page's own picks and saves) without losing a change:
 * one save at a time, and while one is on its way only the newest change waits to follow it.
 * Unlike useSubmit, which ignores a second press, nothing the learner did is dropped.
 */
export function latestSave<T>(send: (value: T) => Promise<unknown>, onError: (error: unknown) => void): (value: T) => void {
  let busy = false;
  let waiting: { value: T } | null = null;

  const run = (value: T) => {
    busy = true;
    send(value)
      .catch(onError)
      .finally(() => {
        busy = false;
        const next = waiting;
        waiting = null;
        if (next) run(next.value);
      });
  };

  return (value: T) => {
    if (busy) waiting = { value };
    else run(value);
  };
}
