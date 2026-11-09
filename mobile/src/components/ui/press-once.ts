import { useRef, useState } from 'react';

/** What a button runs when pressed. An action that returns a promise keeps the button busy until it settles. */
export type PressAction = () => void | Promise<unknown>;

/**
 * Wraps a button's action so a second press is ignored while the first is still running: a
 * double-click, a double tap, or a press during a slow request (audit TC-002). The lock is a ref,
 * so it holds from the first press, before React has re-rendered the button as disabled. The action
 * shows its own errors (useSubmit keeps them for the form), so a rejection only releases the lock.
 */
export function usePressOnce(action: PressAction): { press: () => void; running: boolean } {
  const locked = useRef(false);
  const [running, setRunning] = useState(false);

  const press = () => {
    if (locked.current) return;
    const result = action();
    if (!result || typeof result.then !== 'function') return;
    locked.current = true;
    setRunning(true);
    const release = () => {
      locked.current = false;
      setRunning(false);
    };
    result.then(release, release);
  };

  return { press, running };
}
