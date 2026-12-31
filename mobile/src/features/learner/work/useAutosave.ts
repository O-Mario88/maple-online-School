/**
 * Keeps an assignment's drafts in order: one save at a time, each with everything changed since the last. Until Maple
 * has them the words are on the device too. Words another device saved first are joined with these and saved together,
 * and the learner is told to look.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { ChangedElsewhereError } from '@/lib/work/changed-elsewhere';
import type { DeviceCopy } from '@/lib/work/device-copy';
import { joinWords } from '@/lib/work/join-words';

import type { Draft, WorkActions, WorkPage } from './workspace';

const SAVE_AFTER_MS = 900;
const KEEP_AFTER_MS = 300;
const TRY_AGAIN_MS = 8000;
/** Two devices typing at once may overtake each other; after this many, the usual wait. */
const SAVE_TRIES = 3;

export type Saving = 'saved' | 'saving' | 'waiting' | 'problem';
/** How a save went: 'joined' when another device's words were brought in with it, for the learner to look at. */
export type Kept = 'kept' | 'joined' | 'failed';

const WORDS = ['solution', 'final_answer', 'code', 'code_language', 'understanding', 'plan'] as const;
export type Words = Readonly<Record<(typeof WORDS)[number], string>>;

/** What the learner changed that Maple does not have, beside the words Maple held when they changed them. */
export interface UnsentDraft {
  readonly was: Partial<Words>;
  readonly draft: Draft;
}

/** What the device kept, or null when it is not a draft this page can read. */
export function unsentDraftFrom(kept: unknown): UnsentDraft | null {
  const { was, draft } = (kept ?? {}) as Partial<UnsentDraft>;
  const texts = (o: object) => WORDS.every((k) => ['undefined', 'string'].includes(typeof (o as Partial<Words>)[k]));
  return was && draft && typeof was === 'object' && typeof draft === 'object' && texts(was) && texts(draft) ? { was, draft } : null;
}

export const wordsOf = (w: WorkPage): Words => ({
  solution: w.solution,
  final_answer: w.final_answer,
  code: w.code,
  code_language: w.code_language,
  understanding: w.thinking?.understanding ?? '',
  plan: w.thinking?.plan ?? '',
});

const isEmpty = (draft: Draft) => Object.keys(draft).length === 0;

/** The words both devices now show, and what of them Maple still lacks. */
export function joinDraft({ was, draft }: UnsentDraft, theirs: Words): { readonly shown: Words; readonly left: Draft } {
  // The language is picked, not written, so it is this device's when it was changed here.
  const joined = WORDS.filter((k) => draft[k] !== undefined).map((k) => [k, k === 'code_language' ? draft[k] : joinWords(was[k], draft[k], theirs[k])] as const);
  const left = Object.fromEntries(joined.filter(([k, text]) => text !== theirs[k]));
  return { shown: { ...theirs, ...Object.fromEntries(joined) }, left: { ...left, ...(draft.checklist ? { checklist: draft.checklist } : {}) } };
}

/** The page as it opens: what Maple holds, with what this device kept from last time. */
export function openWith(work: WorkPage, copy: DeviceCopy<UnsentDraft> | undefined): { readonly shown: Words; readonly left: Draft } {
  const found = work.editable ? (copy?.read() ?? null) : null;
  return found ? joinDraft(found, wordsOf(work)) : { shown: wordsOf(work), left: {} };
}

export function useAutosave(work: WorkPage, actions: WorkActions, copy: DeviceCopy<UnsentDraft> | undefined, left: Draft, onJoined: (shown: Words) => void) {
  const [saving, setSaving] = useState<Saving>(isEmpty(left) ? 'saved' : 'waiting');
  /** Maple's words as this page last knew them, and the version they carry. */
  const held = useRef<{ readonly words: Words; readonly version: string }>({ words: wordsOf(work), version: work.version });
  const pending = useRef<Draft>(left);
  const sending = useRef<Draft>({});
  const running = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ actions, copy, onJoined });
  useEffect(() => {
    latest.current = { actions, copy, onJoined };
  }, [actions, copy, onJoined]);

  /** Puts on the device what Maple does not have, or lets the copy go when it has everything. */
  const keepHere = useCallback(() => {
    const draft = { ...sending.current, ...pending.current };
    if (isEmpty(draft)) latest.current.copy?.drop();
    else latest.current.copy?.keep({ was: held.current.words, draft });
  }, []);

  /** Brings in what another device saved; true when any of it is new to this page. */
  const join = useCallback(async (): Promise<boolean> => {
    const theirs = await latest.current.actions.readAgain();
    const was = held.current.words;
    const onPage: Words = { ...was, ...pending.current };
    const words = wordsOf(theirs);
    const { shown, left } = joinDraft({ was, draft: pending.current }, words);
    held.current = { words, version: theirs.version };
    pending.current = left;
    const news = WORDS.some((k) => shown[k] !== onPage[k]);
    if (news) latest.current.onJoined(shown);
    return news;
  }, []);

  /** One save of everything waiting; 'stale' when another device saved first. */
  const sendOnce = useCallback(async (): Promise<'kept' | 'stale' | 'failed'> => {
    const draft = pending.current;
    if (isEmpty(draft)) return 'kept';
    [pending.current, sending.current] = [{}, draft];
    try {
      const version = await latest.current.actions.save(draft, held.current.version);
      const { checklist: _ticks, ...words } = draft;
      held.current = { words: { ...held.current.words, ...words }, version };
      return 'kept';
    } catch (e) {
      pending.current = { ...draft, ...pending.current };
      return e instanceof ChangedElsewhereError ? 'stale' : 'failed';
    } finally {
      sending.current = {};
    }
  }, []);

  /** Saves what is waiting, first bringing in whatever another device saved. */
  const sendAll = useCallback(async (): Promise<Kept> => {
    let news = false;
    for (let tries = 0; tries < SAVE_TRIES; tries += 1) {
      const went = await sendOnce();
      if (went !== 'stale') return went === 'kept' && news ? 'joined' : went;
      try {
        news = (await join()) || news;
      } catch {
        return 'failed';
      }
    }
    return 'failed';
  }, [sendOnce, join]);

  /** Saves what is waiting now. */
  const flush = useCallback(async (): Promise<Kept> => {
    if (timer.current) clearTimeout(timer.current);
    while (running.current) await running.current;
    if (isEmpty(pending.current)) return 'kept';
    setSaving('saving');
    let went: Kept = 'failed';
    running.current = sendAll().then((kept) => {
      went = kept;
    });
    await running.current;
    running.current = null;
    keepHere();
    setSaving(went === 'failed' ? 'problem' : isEmpty(pending.current) ? 'saved' : 'waiting');
    return went;
  }, [sendAll, keepHere]);

  const keep = useCallback(
    (change: Draft) => {
      pending.current = { ...pending.current, ...change };
      setSaving('waiting');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        keepHere();
        timer.current = setTimeout(() => void flush(), SAVE_AFTER_MS - KEEP_AFTER_MS);
      }, KEEP_AFTER_MS);
    },
    [flush, keepHere],
  );

  // Words kept from last time are sent as soon as the page is open; with none, any old copy goes.
  useEffect(() => {
    if (isEmpty(pending.current)) keepHere();
    else void flush();
  }, [flush, keepHere]);

  // A save that failed is tried again while the page is open.
  useEffect(() => {
    if (saving !== 'problem') return undefined;
    const again = setTimeout(() => void flush(), TRY_AGAIN_MS);
    return () => clearTimeout(again);
  }, [saving, flush]);

  // Leaving the page or the app keeps what is left here, then saves it.
  useEffect(() => {
    const leave = () => {
      if (isEmpty(pending.current)) return;
      keepHere();
      void flush();
    };
    const leaving = AppState.addEventListener('change', (state) => {
      if (state !== 'active') leave();
    });
    return () => {
      leaving.remove();
      leave();
    };
  }, [flush, keepHere]);

  return { saving, keep, flush, join, version: () => held.current.version };
}
