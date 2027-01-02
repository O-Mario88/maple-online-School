/**
 * What a learner is doing in the workspace: what they typed and ticked, kept a moment after they stop (useAutosave),
 * what they add, and handing it in.
 */
import { useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react';

import type { Recording } from '@/features/network/qa/use-voice-note';
import { forgetFile } from '@/lib/files/forget-file';
import type { LocalFile } from '@/lib/network/feedback-media';
import { toast } from '@/lib/toast';
import { ChangedElsewhereError } from '@/lib/work/changed-elsewhere';
import type { DeviceCopy } from '@/lib/work/device-copy';

import { useSecondsLeft } from './Timed';
import { openWith, type UnsentDraft, useAutosave, type Words } from './useAutosave';
import { besideFile, missingFrom, progressOf, runningTime, type Thoughts, type Typed, type UploadKind, type WorkActions, type WorkPage } from './workspace';

const why = (e: unknown, otherwise: string) => (e instanceof Error && e.message ? e.message : otherwise);

const JOINED = 'You also wrote in this assignment on another device. The words from both are here now. Check them before you go on.';

const typedFrom = ({ solution, final_answer, code, code_language }: Words): Typed => ({ solution, final_answer, code, code_language });
const thoughtsFrom = ({ understanding, plan }: Words): Thoughts => ({ understanding, plan });

/** What the learner said, held by the page so that it outlasts the Viva tab; the page's own copy goes when the page does. */
function useSaid() {
  const [unsent, keep] = useState<Recording | null>(null);
  const [speaking, hold] = useState(false);
  const leave = useEffectEvent(() => {
    if (unsent) forgetFile(unsent.uri);
  });
  useEffect(() => () => leave(), []);
  /** `unsent`: recorded, but not with Maple yet. `speaking`: the microphone is on or paused. */
  return { unsent, keep, speaking, hold };
}

export function useWorkspace(work: WorkPage, actions: WorkActions, copy?: DeviceCopy<UnsentDraft>) {
  const [opened] = useState(() => openWith(work, copy));
  const [typed, setTyped] = useState<Typed>(() => typedFrom(opened.shown));
  const [thoughts, setThoughts] = useState<Thoughts>(() => thoughtsFrom(opened.shown));
  const [ticks, setTicks] = useState<Readonly<Record<string, boolean>>>({});
  const [busy, setBusy] = useState<'upload' | 'submit' | null>(null);
  const voice = useSaid();
  /** Counts the times another device's words were brought in: the typed page fills itself once, so it opens afresh. */
  const [joins, setJoins] = useState(0);
  const onJoined = useCallback((shown: Words) => {
    setTyped(typedFrom(shown));
    setThoughts(thoughtsFrom(shown));
    setJoins((n) => n + 1);
    toast(JOINED);
  }, []);
  const { saving, keep, flush, join, version } = useAutosave(work, actions, copy, opened.left, onJoined);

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
      if ((await flush()) === 'failed') return;
      const among = besideFile(work, file.path);
      // A file that is not among the learner's own came with the assignment.
      await actions.open(file, among.length > 0 ? { among, about: work.title, voice: 'You explain your work' } : { about: work.title });
    } catch (e) {
      toast(why(e, 'Could not open that file. Please try again.'));
    }
  };

  /** On the bell what is on the page goes in, whatever it still lacks. Where that fails, Maple hands in what it has. */
  const [rang, setRang] = useState(false);
  const timeUp = async () => {
    setRang(true);
    try {
      if ((await flush()) === 'failed') throw new Error('not saved');
      await actions.submit({ ...typed, ...(work.thinking ? thoughts : {}), checklist: ticks }, version());
      toast('Time is up. Your work has been handed in.');
    } catch {
      await actions.readAgain().catch(() => undefined);
    }
  };
  const timed = runningTime(work);
  const secondsLeft = useSecondsLeft(timed, () => void timeUp());
  const over = timed !== null && (rang || secondsLeft === 0);

  const missing = missingFrom(typed, work.uploads, work.viva, voice.unsent !== null);
  const canSubmit = missing.length === 0 && work.editable && !work.closed;
  const submit = async (): Promise<boolean> => {
    setBusy('submit');
    try {
      const kept = await flush();
      if (kept === 'failed') throw new Error('Your work could not be saved. Check your connection and try again.');
      // The learner reads joined words before they hand them in; they have been told to.
      if (kept === 'joined') return false;
      await actions.submit({ ...typed, ...(work.thinking ? thoughts : {}), checklist: ticks }, version());
      return true;
    } catch (e) {
      if (e instanceof ChangedElsewhereError && (await join().catch(() => false))) return false;
      toast(why(e, 'Could not submit your work. Please try again.'));
      return false;
    } finally {
      setBusy(null);
    }
  };

  return { work: over ? { ...work, editable: false } : work, secondsLeft, over, readAgain: actions.readAgain, typed, thoughts, think, write, type, checklist, tick, progress: progressOf(checklist), saving, joins, retry: flush, busy, add, remove, open, address: actions.address, missing, canSubmit, submit, voice };
}

export type Workspace = ReturnType<typeof useWorkspace>;
