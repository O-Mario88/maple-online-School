import { useRef, useState } from 'react';

/** A fresh Idempotency-Key: one per intent, so a retry of the same request can't save it twice. */
export function newIdempotencyKey(): string {
  const random = Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12);
  return `app-${Date.now().toString(36)}-${random}`;
}

/** One key per intent for a write that isn't a form: the same request sent again after a failure keeps its key. */
export function useIntentKey(): { keyFor: (input: unknown) => string; sent: () => void } {
  const held = useRef<{ key: string; intent: string } | null>(null);
  return {
    keyFor: (input) => {
      const intent = JSON.stringify(input) ?? '';
      const current = held.current?.intent === intent ? held.current : { key: newIdempotencyKey(), intent };
      held.current = current;
      return current.key;
    },
    sent: () => {
      held.current = null;
    },
  };
}

/** How a submit ended: saved, refused or failed, or ignored because one was already running. */
export type Submitted<R> = { status: 'done'; value: R } | { status: 'failed'; error: Error } | { status: 'ignored' };

export interface Submit<A, R> {
  /** Sends the request unless one is already in flight; never throws. */
  submit: (input: A) => Promise<Submitted<R>>;
  /** True while a request is in flight. */
  busy: boolean;
  /** The last failure, cleared when the next submit starts. */
  error: Error | null;
}

/** The request itself: it sends `key` as the Idempotency-Key header and throws on failure. */
export type SendRequest<A, R> = (input: A, key: string) => Promise<R>;

const IGNORED = { status: 'ignored' } as const;

/**
 * How long after a success a second press still counts as the same press. A fast API can answer
 * before the second half of a double tap lands, while the form is still on screen: on the real
 * build a double tap on the new assignment form saved two drafts (e2e/real/double-submit.spec.ts).
 * Platforms treat presses within about half a second as a double press; this allows twice that.
 */
export const DOUBLE_PRESS_MS = 1_000;

/**
 * Submit once (audit PV-001, PC-001, TC-002, DS-011). Every write form sends through this:
 * - a synchronous lock (a ref) ignores a second call while one is in flight, before React has
 *   re-rendered the button as disabled, and for DOUBLE_PRESS_MS after a success;
 * - one Idempotency-Key per intent: the key is made for the first attempt and kept for retries of
 *   the same request after a failure (the server answers a repeat with its first result), and a new
 *   one is made after a success or when the request changes (another invoice, another amount).
 *
 * The hook lives as long as its form, so the key covers every attempt made in that form.
 * `after` runs on success while the lock is still held, e.g. to refresh the queries the write changed;
 * if it fails, the submit still counts as done, because the record was saved.
 */
export function useSubmit<A, R>(send: SendRequest<A, R>, after?: (value: R) => unknown): Submit<A, R> {
  const locked = useRef(false);
  const quietUntil = useRef(0);
  const held = useRef<{ key: string; intent: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const submit = async (input: A): Promise<Submitted<R>> => {
    if (locked.current || Date.now() < quietUntil.current) return IGNORED;
    locked.current = true;
    setBusy(true);
    setError(null);
    const intent = JSON.stringify(input) ?? '';
    const current = held.current?.intent === intent ? held.current : { key: newIdempotencyKey(), intent };
    held.current = current;
    try {
      const value = await send(input, current.key);
      held.current = null;
      // The record is saved: a failed refresh must not show as a failed save, or a retry would save it twice.
      await Promise.resolve()
        .then(() => after?.(value))
        .catch(() => undefined);
      quietUntil.current = Date.now() + DOUBLE_PRESS_MS;
      return { status: 'done', value };
    } catch (e) {
      const failure = e instanceof Error ? e : new Error(String(e));
      setError(failure);
      return { status: 'failed', error: failure };
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  return { submit, busy, error };
}
