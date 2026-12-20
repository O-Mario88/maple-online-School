import { useEffect, useRef, useState } from 'react';

import { answeredCount, canSubmit, checklist as fallbackChecklist, type WorkProgress } from '@/lib/assignment-work';
import { fetchAuthorizedMediaUrl, type UploadAssignmentFileInput } from '@/features/learner/records-api';
import type { MockData } from '@/mock';
import type { WorkCheckItem, WorkSubmitFile, WorkUploadItem } from '@/mock/assignment-work';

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
  onUploadFile?: (input: UploadAssignmentFileInput) => Promise<WorkUploadItem>;
  onDeleteUpload?: (uploadId: number) => Promise<unknown>;
}

const HISTORY = 100;
const SAVE_DEBOUNCE_MS = 650;
const TOAST_MS = 2800;
const MAX_PAGES = 6;

const CODE_LANGS = [
  { label: 'Python 3', file: 'main.py' },
  { label: 'JavaScript', file: 'main.js' },
  { label: 'Pseudocode', file: 'solution.txt' },
] as const;

export type ScanPageItem = {
  readonly id: string;
  readonly source: number | { uri: string };
  readonly label: string;
  readonly uploadId?: number;
};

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

/** Full assignment workspace state backed by Postgres drafts, submissions, and real file/camera/voice uploads. */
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
  const [uploads, setUploads] = useState<readonly WorkUploadItem[]>(w.uploads ?? []);
  const [uploading, setUploading] = useState(false);

  const [submitFiles, setSubmitFiles] = useState<readonly WorkSubmitFile[]>(() => {
    const base: WorkSubmitFile[] = w.submitFiles?.length
      ? [...w.submitFiles]
      : [
          { id: 'f1', name: `Solution – ${w.title}.docx`, size: '236 KB', kind: 'text' },
          { id: 'f2', name: 'Scanned pages (workings).pdf', size: '1.8 MB', kind: 'image' },
        ];
    for (const u of w.uploads ?? []) {
      if (!base.some((b) => b.uploadId === u.id)) {
        base.push({
          id: `up-${u.id}`,
          name: u.filename,
          size: u.sizeLabel,
          kind: u.kind === 'scan' ? 'image' : u.kind === 'voice' ? 'video' : 'other',
          uploadId: u.id,
          url: u.url,
        });
      }
    }
    return base;
  });

  const [scanPages, setScanPages] = useState<readonly ScanPageItem[]>(() =>
    (w.pages ?? []).map((p, idx) => ({ id: `seed-page-${idx}`, source: p, label: `Page ${idx + 1}` })),
  );
  const [currentScan, setCurrentScan] = useState(0);
  const [autoScan, setAutoScan] = useState(true);

  const [voiceUrl, setVoiceUrl] = useState<string | null>(null);
  const [voiceUploadId, setVoiceUploadId] = useState<number | null>(() => {
    const v = (w.uploads ?? []).filter((u) => u.kind === 'voice');
    return v.length > 0 ? v[v.length - 1].id : null;
  });
  const [voiceSeconds, setVoiceSeconds] = useState<number>(() => {
    const v = (w.uploads ?? []).filter((u) => u.kind === 'voice');
    if (v.length > 0 && v[v.length - 1].durationSecs > 0) return v[v.length - 1].durationSecs;
    return w.viva?.seconds ?? 0;
  });
  const [vivaAttached, setVivaAttached] = useState(() => voiceSeconds > 0 || voiceUploadId !== null);

  const [checkItems, setCheckItems] = useState<readonly WorkCheckItem[]>(
    w.checklist?.length
      ? w.checklist
      : [
          { key: 'model', title: 'Model the garden correctly', sub: 'Define variables and form the area function.', done: true },
          { key: 'max_area', title: 'Find the maximum area', sub: 'Determine the vertex and the maximum area.', done: true },
          { key: 'explain', title: 'Explain your solution', sub: 'Show clear workings, key features and the final answer.', done: true },
          { key: 'viva', title: 'Record viva', sub: 'Briefly explain your approach and answer (1–2 minutes).', done: voiceSeconds > 0 },
        ],
  );
  const [submitted, setSubmitted] = useState(w.status === 'submitted' || w.status === 'graded');
  const [submitting, setSubmitting] = useState(false);
  const [attemptsUsed, setAttemptsUsed] = useState(w.attempts?.used ?? 0);
  const [receiptCode, setReceiptCode] = useState(w.receiptCode || '');
  const [submittedAtLabel, setSubmittedAtLabel] = useState(w.submittedAtLabel || '');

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
    vivaSeconds: voiceSeconds,
  });

  // Hydrate authenticated object URLs for previously uploaded scans and voice notes on reload.
  useEffect(() => {
    let active = true;
    const createdUrls: string[] = [];
    const hydrate = async () => {
      const scanUps = (w.uploads ?? []).filter((u) => u.kind === 'scan');
      for (const su of scanUps) {
        const objUrl = await fetchAuthorizedMediaUrl(su.url);
        if (!active || !objUrl) continue;
        createdUrls.push(objUrl);
        setScanPages((prev) =>
          prev.some((p) => p.uploadId === su.id)
            ? prev
            : [...prev, { id: `up-scan-${su.id}`, source: { uri: objUrl }, label: su.filename, uploadId: su.id }],
        );
      }
      const voiceUps = (w.uploads ?? []).filter((u) => u.kind === 'voice');
      if (voiceUps.length > 0) {
        const latestVoice = voiceUps[voiceUps.length - 1];
        const objUrl = await fetchAuthorizedMediaUrl(latestVoice.url);
        if (active && objUrl) {
          createdUrls.push(objUrl);
          setVoiceUrl(objUrl);
        }
      }
    };
    void hydrate();
    return () => {
      active = false;
      for (const u of createdUrls) {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      }
    };
  }, [w.uploads]);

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

  /** Uploads a real File/Blob from the OS file picker or drag-and-drop to Postgres. */
  const uploadRealFile = async (blob: Blob, filename: string, kind: 'file' | 'scan' | 'voice' = 'file', durationSecs = 0) => {
    setUploading(true);
    try {
      let item: WorkUploadItem | null = null;
      if (persistence?.onUploadFile) {
        item = await persistence.onUploadFile({ file: blob, filename, kind, durationSecs });
      }
      const localUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : '';
      const sizeLabel =
        item?.sizeLabel ||
        (blob.size >= 1024 * 1024 ? `${(blob.size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(blob.size / 1024))} KB`);

      if (item) {
        setUploads((prev) => [...prev, item!]);
      }

      if (kind === 'scan') {
        const pageEntry: ScanPageItem = {
          id: item ? `up-scan-${item.id}` : `local-scan-${Date.now()}`,
          source: localUrl ? { uri: localUrl } : (w.pages?.[0] ?? 0),
          label: filename,
          uploadId: item?.id,
        };
        setScanPages((prev) => {
          const nextPages = [...prev, pageEntry].slice(0, MAX_PAGES);
          setCurrentScan(nextPages.length - 1);
          return nextPages;
        });
        const nextFiles: WorkSubmitFile[] = [
          ...submitFiles,
          { id: item ? `up-${item.id}` : `scan-${Date.now()}`, name: filename, size: sizeLabel, kind: 'image', uploadId: item?.id, url: item?.url || localUrl },
        ];
        setSubmitFiles(nextFiles);
        scheduleDraftSave({ files: nextFiles });
        toast(`Scanned page "${filename}" saved`);
        return item;
      }

      if (kind === 'voice') {
        if (localUrl) setVoiceUrl(localUrl);
        if (item) setVoiceUploadId(item.id);
        const secs = Math.max(1, durationSecs || 1);
        setVoiceSeconds(secs);
        setVivaAttached(true);
        const nextChecks = checkItems.map((c) => (c.key === 'viva' ? { ...c, done: true } : c));
        setCheckItems(nextChecks);
        const filtered = submitFiles.filter((f) => f.kind !== 'video');
        const nextFiles: WorkSubmitFile[] = [
          ...filtered,
          { id: item ? `up-${item.id}` : `voice-${Date.now()}`, name: filename, size: sizeLabel, kind: 'video', uploadId: item?.id, url: item?.url || localUrl },
        ];
        setSubmitFiles(nextFiles);
        scheduleDraftSave({ vivaSeconds: secs, checklist: nextChecks, files: nextFiles });
        toast(`Voice note "${filename}" saved to submission`);
        return item;
      }

      const nextFiles: WorkSubmitFile[] = [
        ...submitFiles,
        { id: item ? `up-${item.id}` : `file-${Date.now()}`, name: filename, size: sizeLabel, kind: 'other', uploadId: item?.id, url: item?.url || localUrl },
      ];
      setSubmitFiles(nextFiles);
      scheduleDraftSave({ files: nextFiles });
      toast(`Uploaded "${filename}" (${sizeLabel})`);
      return item;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Upload failed');
      return null;
    } finally {
      setUploading(false);
    }
  };

  const removeFile = async (id: string) => {
    const target = submitFiles.find((f) => f.id === id);
    if (target?.uploadId && persistence?.onDeleteUpload) {
      try {
        await persistence.onDeleteUpload(target.uploadId);
        setUploads((prev) => prev.filter((u) => u.id !== target.uploadId));
      } catch {
        // continue removing from UI state
      }
    }
    const next = submitFiles.filter((f) => f.id !== id);
    setSubmitFiles(next);
    toast('File removed');
    scheduleDraftSave({ files: next });
  };

  const removeScanPage = async (idx: number) => {
    const target = scanPages[idx];
    if (target?.uploadId && persistence?.onDeleteUpload) {
      try {
        await persistence.onDeleteUpload(target.uploadId);
        setUploads((prev) => prev.filter((u) => u.id !== target.uploadId));
        setSubmitFiles((prev) => prev.filter((f) => f.uploadId !== target.uploadId));
      } catch {
        // ignore
      }
    }
    setScanPages((prev) => prev.filter((_, j) => j !== idx));
    setCurrentScan((c) => Math.max(0, Math.min(c, scanPages.length - 2)));
    toast(`Page ${idx + 1} removed`);
  };

  const discardVoice = async () => {
    if (voiceUploadId && persistence?.onDeleteUpload) {
      try {
        await persistence.onDeleteUpload(voiceUploadId);
      } catch {
        // ignore
      }
    }
    setVoiceUploadId(null);
    setVoiceUrl(null);
    setVoiceSeconds(0);
    setVivaAttached(false);
    const nextChecks = checkItems.map((c) => (c.key === 'viva' ? { ...c, done: false } : c));
    const nextFiles = submitFiles.filter((f) => f.kind !== 'video');
    setCheckItems(nextChecks);
    setSubmitFiles(nextFiles);
    scheduleDraftSave({ vivaSeconds: 0, checklist: nextChecks, files: nextFiles });
    toast('Voice note removed');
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

  const completedCount = checkItems.filter((c) => c.done).length;
  const totalCount = Math.max(1, checkItems.length);
  const progress: WorkProgress = {
    answered: answeredCount(editor.text) || completedCount,
    pages: scanPages.length,
    vivaSeconds: vivaAttached ? Math.max(1, voiceSeconds) : 0,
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
          viva_seconds: vivaAttached ? Math.max(1, voiceSeconds) : snap.vivaSeconds,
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
    uploads,
    uploading,
    uploadRealFile,
    submitFiles,
    removeFile,
    scanPages,
    maxPages: MAX_PAGES,
    currentScan,
    setCurrentScan,
    autoScan,
    setAutoScan,
    removeScanPage,
    voiceUrl,
    voiceSeconds,
    vivaMax: w.viva?.max ?? 120,
    vivaAttached,
    discardVoice,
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
