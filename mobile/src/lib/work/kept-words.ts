/**
 * Boxes the learner saves with a button: what they type is on the device until Maple has it, so closing the app, or a
 * save that never got through, loses nothing. Pages that save by themselves have their own (useAutosave, useUnsentWork).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useOptionalMe } from '@/lib/auth/auth-context';

import { joinWords } from './join-words';
import { dropUnsent, keepUnsent, readUnsent } from './unsent';

const KEEP_AFTER_MS = 300;

export type Boxes = Readonly<Record<string, string>>;

interface Kept {
  /** What Maple held when these words were typed. */
  readonly was: Boxes;
  readonly now: Boxes;
}

const isBoxes = (v: unknown): v is Boxes => typeof v === 'object' && v !== null && Object.values(v).every((text) => typeof text === 'string');

function keptFrom(raw: unknown): Kept | null {
  const { was, now } = (raw ?? {}) as Partial<Kept>;
  return isBoxes(was) && isBoxes(now) ? { was, now } : null;
}

const same = (a: Boxes, b: Boxes) => Object.keys(a).every((k) => (a[k] ?? '').trim() === (b[k] ?? '').trim());

/** What Maple holds, with the words this device kept; both where another device changed the same box since. */
function restored<B extends Boxes>(saved: B, kept: Kept): B {
  return Object.fromEntries(Object.entries(saved).map(([k, text]) => [k, k in kept.now ? joinWords(kept.was[k], kept.now[k], text) : text])) as B;
}

/**
 * The words of some boxes and their setter, as useState gives them. `work` names the boxes on this device, or is null
 * while they can't be written in; `saved` is what Maple holds. Words that reach Maple from elsewhere while the page is
 * open are joined with these; `sending` says this page is saving, so what comes back is its own.
 */
export function useKeptBoxes<B extends Boxes>(work: string | null, saved: B, sending = false): readonly [B, (next: B) => void] {
  const me = useOptionalMe()?.id;
  const place = me === undefined || work === null ? null : { me, work };
  const name = place && `${place.me}.${place.work}`;
  const [typed, setTyped] = useState(saved);
  const [seen, setSeen] = useState(saved);
  const [readFrom, setReadFrom] = useState<string | null>(null);
  if (place && name !== readFrom) {
    setReadFrom(name);
    const kept = keptFrom(readUnsent(place.me, place.work));
    if (kept) setTyped(restored(saved, kept));
  }

  if (!same(saved, seen)) {
    setSeen(saved);
    if (!sending) setTyped(restored(saved, { was: seen, now: typed }));
  }

  const latest = useRef({ place, seen, typed });
  const closed = useRef(false);
  useEffect(() => {
    latest.current = { place, seen, typed };
  });
  const keepNow = useCallback(() => {
    const { place: at, seen: was, typed: now } = latest.current;
    if (!at) return;
    if (same(now, was)) dropUnsent(at.me, at.work);
    else keepUnsent(at.me, at.work, { was, now });
  }, []);

  useEffect(() => {
    const later = setTimeout(keepNow, KEEP_AFTER_MS);
    return () => clearTimeout(later);
  }, [typed, seen, name, keepNow]);
  useEffect(() => {
    closed.current = false;
    const leaving = AppState.addEventListener('change', (state) => {
      if (state !== 'active') keepNow();
    });
    return () => {
      leaving.remove();
      keepNow();
      closed.current = true;
    };
  }, [keepNow]);

  const write = useCallback((next: B) => {
    latest.current = { ...latest.current, typed: next };
    // A save that closes the page clears its words afterwards, when nothing else would put that on the device.
    if (closed.current) keepNow();
    else setTyped(next);
  }, [keepNow]);
  return [typed, write];
}

/** One box of it. */
export function useKeptText(work: string | null, saved: string, sending = false): readonly [string, (next: string) => void] {
  const [{ text }, write] = useKeptBoxes(work, { text: saved }, sending);
  return [text, useCallback((next: string) => write({ text: next }), [write])];
}
