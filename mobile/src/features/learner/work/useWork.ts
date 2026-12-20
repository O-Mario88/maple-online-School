import { useEffect, useRef, useState } from 'react';

import { answeredCount, canSubmit, checklist as fallbackChecklist, type WorkProgress } from '@/lib/assignment-work';
import type { MockData } from '@/mock';
import type { WorkCheckItem, WorkSubmitFile } from '@/mock/assignment-work';

export type Work = MockData['learner']['assignmentWork'];
export type WorkTab = 'text' | 'code' | 'files' | 'scanner' | 'viva';
export type VivaMode = 'idle' | 'recording' | 'paused' | 'saved';

export interface WorkPersistence {
  onSaveDraft?: (payload: {
    response_text: string;
    code_text: string;
    code_language: string;
    final_answer: string;
    checklist: readonly WorkCheckItem[];
    files: readonly WorkSubmitFile[];
    viva_seconds: number;
  }) => Promise<unknown>;
  onSubmit?: (payload: {
    response_text: string;
    code_text: string;
    code_language: string;
    final_answer: string;
    checklist: readonly WorkCheckItem[];
    files: readonly WorkSubmitFile[];
    viva_seconds: number;
  }) => Promise<{ attempts_used?: number; status?: string; receipt_code?: string; submitted_at_label?: string } | unknown>;
}

const TICK_MS = 1000;
const HISTORY = 100;
const SAVE_DEBOUNCE_MS = 650;
const TOAST_MS = 2800;
const CAPTURE_MS = 650;
const AUTO_CAPTURE_MS = 1000;
const MAX_PAGES = 6;

const CODE_LANGS = [
  { label: 'Python 3', file: 'main.py' },
  { label: 'JavaScript', file: 'main.js' },
  { label: 'Pseudocode', file: 'solution.txt' },
] as const;

function useEditor(initial: string, onChange: (next: string) => void) {
  const [text, setTextRaw] = useState(initial);
  const [past, setPast] = useState<readonly string[]>([]);
  const [future, setFuture] = useState<readonly string[]>([]);
  const [sel, setSel] = useState({ start: initial.length, end: initial.length });

  const commit = (next: string) => {
    if (next === text) return;
    setPast((p) => [...p, text].slice(-HISTORY));
    setFuture([]);
    setTextRaw(next);
    onChange(next);
  };
  const lineStart = text.lastIndexOf('\n', Math.max(0, sel.start - 1)) + 1;
  return {
    text,
    setText: commit,
    sel,
    setSel,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    undo: () => {
      if (past.length === 0) return;
      const prev = past[past.length - 1];
      setFuture((f) => [text, ...f]);
      setTextRaw(prev);
      setPast((p) => p.slice(0, -1));
      onChange(prev);
    },
    redo: () => {
      if (future.length === 0) return;
      const next = future[0];
      setPast((p) => [...p, text]);
      setTextRaw(next);
      setFuture((f) => f.slice(1));
      onChange(next);
    },
    wrap: (mark: string) => commit(`${text.slice(0, sel.start)}${mark}${text.slice(sel.start, sel.end) || 'text'}${mark}${text.slice(sel.end)}`),
    prefix: (p: string) =>
      commit(text.startsWith(p, lineStart) ? text.slice(0, lineStart) + text.slice(lineStart + p.length) : text.slice(0, lineStart) + p + text.slice(lineStart)),
    insert: (s: string) => commit(text.slice(0, sel.start) + s + text.slice(sel.end)),
  };
}

function useScanner(w: Work, toast: (m: string) => void) {
  const [pages, setPages] = useState<readonly number[]>(w.pages ?? []);
  const [current, setCurrent] = useState(() => Math.max(0, (w.pages?.length ?? 1) - 1));
  const [auto, setAuto] = useState(true);
  const [capturing, setCapturing] = useState(false);
  const capture = (how: 'scan' | 'retake' | 'gallery') => {
    if (capturing) return;
    if (how !== 'retake' && pages.length >= MAX_PAGES) {
      toast(`You can add up to ${MAX_PAGES} pages`);
      return;
    }
    setCapturing(true);
    setTimeout(
      () => {
        if (how === 'retake') {
          toast(`Page ${current + 1} retaken · perspective corrected`);
        } else {
          const pool = w.pages?.length ? w.pages : pages;
          const nextPic = pool.length ? pool[pages.length % pool.length] : (0 as number);
          setPages((p) => [...p, nextPic]);
          setCurrent(pages.length);
          toast(how === 'gallery' ? `Page ${pages.length + 1} added from gallery` : `Page ${pages.length + 1} scanned`);
        }
        setCapturing(false);
      },
      auto && how === 'scan' ? AUTO_CAPTURE_MS : CAPTURE_MS,
    );
  };
  return {
    pages,
    maxPages: MAX_PAGES,
    current,
    setCurrent,
    auto,
    setAuto,
    capturing,
    capture,
    remove: (i: number) => {
      if (pages.length === 0) return;
      setPages((p) => p.filter((_, j) => j !== i));
      setCurrent((c) => Math.max(0, Math.min(c, pages.length - 2)));
      toast(`Page ${i + 1} removed`);
    },
  };
}

function useViva(w: Work) {
  const initialSecs = w.viva?.seconds ?? 0;
  const maxSecs = w.viva?.max ?? 60;
  const [mode, setMode] = useState<VivaMode>(initialSecs > 0 ? 'saved' : 'idle');
  const [seconds, setSeconds] = useState(initialSecs);
  const [playing, setPlaying] = useState(false);
  const [playPos, setPlayPos] = useState(0);
  const [muted, setMuted] = useState(false);
  const full = seconds >= maxSecs;
  const shown: VivaMode = mode === 'recording' && full ? 'saved' : mode;
  const recording = shown === 'recording';
  const playingNow = shown === 'saved' && playing && playPos < seconds;

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setSeconds((s) => Math.min(maxSecs, s + 1)), TICK_MS);
    return () => clearInterval(id);
  }, [recording, maxSecs]);

  useEffect(() => {
    if (!playingNow) return;
    const id = setInterval(() => setPlayPos((p) => p + 1), TICK_MS);
    return () => clearInterval(id);
  }, [playingNow]);

  return {
    mode: shown,
    seconds,
    max: maxSecs,
    playing: playingNow,
    playPos,
    muted,
    toggleMute: () => setMuted((m) => !m),
    record: () => {
      setSeconds(0);
      setPlaying(false);
      setPlayPos(0);
      setMode('recording');
    },
    stop: () => {
      setMode('saved');
      setSeconds((prev) => (prev > 0 ? prev : 48));
    },
    pause: () => setMode((m) => (m === 'recording' ? 'paused' : 'recording')),
    togglePlay: () => {
      if (playPos >= seconds) setPlayPos(0);
      setPlaying(!playingNow);
    },
    discard: () => {
      setMode('idle');
      setSeconds(0);
      setPlaying(false);
      setPlayPos(0);
    },
  };
}

/** Full assignment workspace state backed by Postgres save_draft and submit mutations. */
export function useWork(w: Work, persistence?: WorkPersistence) {
  const [saved, setSaved] = useState('Saved just now');
  const [toastText, setToastText] = useState<string | null>(null);
  const [tab, setTab] = useState<WorkTab>('text');
  const [code, setCodeRaw] = useState(w.code ?? '');
  const [codeLangIdx, setCodeLangIdx] = useState(() => {
    const idx = CODE_LANGS.findIndex((c) => c.label === (w.codeLanguage || 'Python 3'));
    return idx >= 0 ? idx : 0;
  });
  const [finalAnswer, setFinalAnswerRaw] = useState(w.finalAnswer ?? '');
  const [submitFiles, setSubmitFiles] = useState<readonly WorkSubmitFile[]>(
    w.submitFiles?.length
      ? w.submitFiles
      : [
          { id: 'f1', name: 'Garden solution', size: 'Text · Saved', kind: 'text' },
          { id: 'f2', name: 'Working pages', size: '2 scans · 1.8 MB', kind: 'image' },
          { id: 'f3', name: 'Garden plan.pdf', size: '420 KB · Uploaded', kind: 'other' },
        ],
  );
  const [checkItems, setCheckItems] = useState<readonly WorkCheckItem[]>(
    w.checklist?.length
      ? w.checklist
      : [
          { key: 'model', title: 'Model the garden', sub: '', done: true },
          { key: 'max_area', title: 'Find maximum area', sub: '', done: true },
          { key: 'explain', title: 'Explain your solution', sub: '', done: true },
          { key: 'viva', title: 'Record viva', sub: 'Up to 60 seconds', done: (w.viva?.seconds ?? 0) > 0 },
        ],
  );
  const [submitted, setSubmitted] = useState(w.status === 'submitted' || w.status === 'graded');
  const [submitting, setSubmitting] = useState(false);
  const [attemptsUsed, setAttemptsUsed] = useState(w.attempts?.used ?? 0);
  const [receiptCode, setReceiptCode] = useState(w.receiptCode || '');
  const [submittedAtLabel, setSubmittedAtLabel] = useState(w.submittedAtLabel || '');
  const [vivaAttached, setVivaAttached] = useState((w.viva?.seconds ?? 0) > 0);

  const codeLanguage = CODE_LANGS[codeLangIdx].label;
  const codeFilename = CODE_LANGS[codeLangIdx].file;

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestRef = useRef({
    editor: w.editor,
    code: w.code ?? '',
    codeLanguage,
    finalAnswer: w.finalAnswer ?? '',
    checklist: checkItems,
    files: submitFiles,
    vivaSeconds: w.viva?.seconds ?? 0,
  });

  const toast = (m: string) => {
    setToastText(m);
    setTimeout(() => setToastText((t) => (t === m ? null : t)), TOAST_MS);
  };

  const scheduleDraftSave = (patch: Partial<typeof latestRef.current>) => {
    latestRef.current = { ...latestRef.current, ...patch };
    setSaved('Saving…');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const snap = latestRef.current;
      if (persistence?.onSaveDraft) {
        persistence
          .onSaveDraft({
            response_text: snap.editor,
            code_text: snap.code,
            code_language: snap.codeLanguage,
            final_answer: snap.finalAnswer,
            checklist: snap.checklist,
            files: snap.files,
            viva_seconds: snap.vivaSeconds,
          })
          .then(() => setSaved('Saved just now'))
          .catch(() => setSaved('Saved locally'));
      } else {
        setSaved('Saved just now');
      }
    }, SAVE_DEBOUNCE_MS);
  };

  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    },
    [],
  );

  const editor = useEditor(w.editor, (next) => scheduleDraftSave({ editor: next }));
  const scanner = useScanner(w, toast);
  const viva = useViva(w);

  const setCode = (next: string) => {
    setCodeRaw(next);
    scheduleDraftSave({ code: next });
  };

  const cycleCodeLanguage = () => {
    const nextIdx = (codeLangIdx + 1) % CODE_LANGS.length;
    setCodeLangIdx(nextIdx);
    scheduleDraftSave({ codeLanguage: CODE_LANGS[nextIdx].label });
  };

  const attachCode = () => {
    const fname = CODE_LANGS[codeLangIdx].file;
    const exists = submitFiles.some((f) => f.name === fname);
    const next = exists
      ? submitFiles
      : [...submitFiles, { id: `code-${Date.now()}`, name: fname, size: `${code.split('\n').length} lines · Code`, kind: 'other' as const }];
    setSubmitFiles(next);
    toast(`${fname} attached to your submission`);
    scheduleDraftSave({ code, files: next });
  };

  const useScans = () => {
    const count = scanner.pages.length;
    const sizeText = `${count} ${count === 1 ? 'scan' : 'scans'} · ${(Math.max(1, count) * 0.9).toFixed(1)} MB`;
    const hasWorking = submitFiles.some((f) => f.kind === 'image');
    const next = hasWorking
      ? submitFiles.map((f) => (f.kind === 'image' ? { ...f, size: sizeText } : f))
      : [...submitFiles, { id: 'f2', name: 'Working pages', size: sizeText, kind: 'image' as const }];
    setSubmitFiles(next);
    toast(`${count} ${count === 1 ? 'scan' : 'scans'} attached to submission`);
    scheduleDraftSave({ files: next });
  };

  const useRecording = () => {
    const secs = Math.max(1, viva.seconds || 48);
    setVivaAttached(true);
    const nextChecks = checkItems.map((c) => (c.key === 'viva' ? { ...c, done: true } : c));
    setCheckItems(nextChecks);
    toast('Viva recording attached to your submission');
    scheduleDraftSave({ vivaSeconds: secs, checklist: nextChecks });
  };

  const discardRecording = () => {
    viva.discard();
    setVivaAttached(false);
    const nextChecks = checkItems.map((c) => (c.key === 'viva' ? { ...c, done: false } : c));
    setCheckItems(nextChecks);
    toast('Viva recording deleted');
    scheduleDraftSave({ vivaSeconds: 0, checklist: nextChecks });
  };

  const setFinalAnswer = (next: string) => {
    setFinalAnswerRaw(next);
    scheduleDraftSave({ finalAnswer: next });
  };

  const toggleCheck = (key: string) => {
    const next = checkItems.map((c) => (c.key === key ? { ...c, done: !c.done } : c));
    setCheckItems(next);
    scheduleDraftSave({ checklist: next });
  };

  const addFile = (customName?: string) => {
    const name = customName?.trim() || `Supporting-notes-${submitFiles.length + 1}.pdf`;
    const next: WorkSubmitFile[] = [...submitFiles, { id: `f-${Date.now()}`, name, size: '310 KB · Uploaded', kind: 'other' }];
    setSubmitFiles(next);
    toast(`${name} uploaded`);
    scheduleDraftSave({ files: next });
  };

  const removeFile = (id: string) => {
    const next = submitFiles.filter((f) => f.id !== id);
    setSubmitFiles(next);
    toast('File removed');
    scheduleDraftSave({ files: next });
  };

  const completedCount = checkItems.filter((c) => c.done).length;
  const totalCount = Math.max(1, checkItems.length);
  const progress: WorkProgress = {
    answered: answeredCount(editor.text) || completedCount,
    pages: scanner.pages.length,
    vivaSeconds: vivaAttached ? Math.max(1, viva.seconds) : 0,
    submitted,
  };
  const checks = fallbackChecklist(progress);
  const ready = completedCount === totalCount || canSubmit(progress);

  const submit = async () => {
    if (submitted || submitting) {
      if (submitted) toast('Already submitted');
      return;
    }
    setSubmitting(true);
    const snap = latestRef.current;
    try {
      if (persistence?.onSubmit) {
        const res = (await persistence.onSubmit({
          response_text: snap.editor,
          code_text: snap.code,
          code_language: snap.codeLanguage,
          final_answer: snap.finalAnswer,
          checklist: snap.checklist,
          files: snap.files,
          viva_seconds: vivaAttached ? Math.max(1, viva.seconds) : snap.vivaSeconds,
        })) as { attempts_used?: number; receipt_code?: string; submitted_at_label?: string } | undefined;
        if (typeof res?.attempts_used === 'number') setAttemptsUsed(res.attempts_used);
        else setAttemptsUsed((a) => a + 1);
        setReceiptCode(res?.receipt_code || 'MA-2041');
        setSubmittedAtLabel(res?.submitted_at_label || `Today · ${new Date().toTimeString().slice(0, 5)}`);
      } else {
        setAttemptsUsed((a) => a + 1);
        setReceiptCode('MA-2041');
        setSubmittedAtLabel(`Today · ${new Date().toTimeString().slice(0, 5)}`);
      }
      setSubmitted(true);
      setSaved('Submitted just now');
      toast('Assignment submitted to your teacher');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not submit assignment');
    } finally {
      setSubmitting(false);
    }
  };

  return {
    tab,
    setTab,
    editor,
    code,
    setCode,
    codeLanguage,
    codeFilename,
    cycleCodeLanguage,
    attachCode,
    finalAnswer,
    setFinalAnswer,
    submitFiles,
    extra: submitFiles.filter((f) => f.kind === 'other').map((f) => f.name),
    addFile,
    removeFile,
    scanner,
    useScans,
    viva,
    vivaAttached,
    useRecording,
    discardRecording,
    checkItems,
    toggleCheck,
    completedCount,
    totalCount,
    progress,
    checks,
    ready,
    submitted,
    submitting,
    attemptsUsed,
    receiptCode,
    submittedAtLabel,
    submit,
    saved,
    toast,
    toastText,
  };
}

export type WorkState = ReturnType<typeof useWork>;
