/**
 * What a learner is doing in the workspace: what they typed and ticked, kept a moment after they stop, and what they
 * add. A save that fails keeps the words here and tries again.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { LocalFile } from '@/lib/network/feedback-media';
import { toast } from '@/lib/toast';

import { type Draft, missingFrom, progressOf, type Thoughts, type Typed, type UploadKind, type WorkActions, type WorkPage } from './workspace';

const SAVE_AFTER_MS = 900;
const TRY_AGAIN_MS = 8000;

export type Saving = 'saved' | 'saving' | 'waiting' | 'problem';

const why = (e: unknown, otherwise: string) => (e instanceof Error && e.message ? e.message : otherwise);

/** Keeps drafts in order: one save at a time, each with everything changed since the last. */
function useAutosave(actions: WorkActions) {
  const [saving, setSaving] = useState<Saving>('saved');
  const pending = useRef<Draft>({});
  const running = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  }, [actions]);

  /** Saves what is waiting now; false when it could not. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    while (running.current) await running.current;
    const draft = pending.current;
    if (Object.keys(draft).length === 0) return true;
    pending.current = {};
    setSaving('saving');
    let kept = true;
    running.current = latest.current.save(draft).catch(() => {
      kept = false;
      pending.current = { ...draft, ...pending.current };
    });
    await running.current;
    running.current = null;
    const more = Object.keys(pending.current).length > 0;
    setSaving(kept ? (more ? 'waiting' : 'saved') : 'problem');
    return kept;
  }, []);

  const keep = useCallback(
    (change: Draft) => {
      pending.current = { ...pending.current, ...change };
      setSaving('waiting');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_AFTER_MS);
    },
    [flush],
  );

  // A save that failed is tried again while the page is open.
  useEffect(() => {
    if (saving !== 'problem') return undefined;
    const again = setTimeout(() => void flush(), TRY_AGAIN_MS);
    return () => clearTimeout(again);
  }, [saving, flush]);

  // Leaving the page or the app saves what is left.
  useEffect(() => {
    const leaving = AppState.addEventListener('change', (state) => {
      if (state !== 'active') void flush();
    });
    return () => {
      leaving.remove();
      void flush();
    };
  }, [flush]);

  return { saving, keep, flush };
}

export function useWorkspace(work: WorkPage, actions: WorkActions) {
  const [typed, setTyped] = useState<Typed>({ solution: work.solution, final_answer: work.final_answer, code: work.code, code_language: work.code_language });
  const [thoughts, setThoughts] = useState<Thoughts>({ understanding: work.thinking?.understanding ?? '', plan: work.thinking?.plan ?? '' });
  const [ticks, setTicks] = useState<Readonly<Record<string, boolean>>>({});
  const [busy, setBusy] = useState<'upload' | 'submit' | null>(null);
  const { saving, keep, flush } = useAutosave(actions);

  const type = useCallback(
    (change: Partial<Typed>) => {
      setTyped((was) => ({ ...was, ...change }));
      keep(change);
    },
    [keep],
  );
  const write = useCallback((solution: string, final_answer: string) => type({ solution, final_answer }), [type]);

  const think = (change: Partial<Thoughts>) => {
    setThoughts((was) => ({ ...was, ...change }));
    keep(change);
  };

  const checklist = useMemo(() => work.checklist.map((c) => ({ ...c, done: c.key === 'viva' ? c.done : (ticks[c.key] ?? c.done) })), [work.checklist, ticks]);
  const tick = (key: string, done: boolean) => {
    const next = { ...ticks, [key]: done };
    setTicks(next);
    keep({ checklist: next });
  };

  const add = async (kind: UploadKind, files: readonly LocalFile[], seconds?: number): Promise<boolean> => {
    setBusy('upload');
    try {
      // One after another, so pages stay in the order they were chosen.
      for (const file of files) await actions.upload(kind, file, seconds);
      return true;
    } catch (e) {
      toast(why(e, 'Could not add that. Please try again.'));
      return false;
    } finally {
      setBusy(null);
    }
  };
  const remove = async (upload: number) => {
    try {
      await actions.remove(upload);
    } catch (e) {
      toast(why(e, 'Could not remove that. Please try again.'));
    }
  };
  const open = async (file: { path: string; name: string }) => {
    if (file.path === '') return;
    try {
      if (await flush()) await actions.open(file);
    } catch (e) {
      toast(why(e, 'Could not open that file. Please try again.'));
    }
  };

  const missing = missingFrom(typed, work.uploads, work.viva.required);
  const canSubmit = missing.length === 0 && work.editable && !work.closed;
  const submit = async (): Promise<boolean> => {
    setBusy('submit');
    try {
      if (!(await flush())) throw new Error('Your work could not be saved. Check your connection and try again.');
      await actions.submit({ ...typed, ...(work.thinking ? thoughts : {}), checklist: ticks });
      return true;
    } catch (e) {
      toast(why(e, 'Could not submit your work. Please try again.'));
      return false;
    } finally {
      setBusy(null);
    }
  };

  return { work, typed, thoughts, think, write, type, checklist, tick, progress: progressOf(checklist), saving, retry: flush, busy, add, remove, open, address: actions.address, missing, canSubmit, submit };
}

export type Workspace = ReturnType<typeof useWorkspace>;
