/**
 * The Documents step in the real app: the approved design (DocumentsStepViews) with the learner's own files from the
 * Go API. A file goes up as it is chosen, so leaving the page keeps it; only the learner and their centre can read it.
 */
import { useMutation, useQueries } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Platform } from 'react-native';

import { useShell } from '@/components/ui';
import { api, API_URL, session } from '@/lib/api/client';
import { localUri } from '@/lib/files/local-file';
import { saveFile } from '@/lib/files/save-file';
import type { LocalFile } from '@/lib/network/feedback-media';
import { toast } from '@/lib/toast';

import { applicationKey, openStep, reachedOf, useApplication, useAskConsent, useRefreshApplication, Waiting } from './applicationData';
import { adaptDocumentsStep, DOCUMENT_TYPES, type DocumentRow } from './documentsStep';
import { DocumentsStepDesk, type DocumentsStepLive, DocumentsStepPhone, type DocumentThumbs } from './DocumentsStepViews';

const SEND_FAILED = 'Could not upload that file. Please try again.';
const isWeb = Platform.OS === 'web';

async function pickFiles(many: boolean): Promise<LocalFile[]> {
  const picked = await DocumentPicker.getDocumentAsync({ type: DOCUMENT_TYPES, copyToCacheDirectory: true, multiple: many });
  if (picked.canceled) return [];
  return picked.assets.map((a) => ({ uri: a.uri, name: a.name, type: a.mimeType ?? '', ...(a.size == null ? {} : { size: a.size }), ...(a.file ? { file: a.file } : {}) }));
}

async function sendFile(app: number, key: string, f: LocalFile): Promise<void> {
  const body = new FormData();
  body.append('doc_key', key);
  if (isWeb) body.append('file', f.file ?? (await (await fetch(f.uri)).blob()), f.name);
  // React Native sends a file from the device by its address.
  else body.append('file', { uri: f.uri, name: f.name, type: f.type } as unknown as Blob);
  const res = await session.fetch(new Request(`${API_URL}/api/v1/national-exams/applications/${app}/documents/`, { method: 'POST', body }));
  if (res.ok) return;
  const out = (await res.json().catch(() => ({}))) as { detail?: string };
  throw new Error(out.detail ?? SEND_FAILED);
}

async function readFile(app: number, doc: number): Promise<{ bytes: ArrayBuffer; type: string }> {
  const res = await session.fetch(new Request(`${API_URL}/api/v1/national-exams/applications/${app}/documents/${doc}/file/`));
  if (!res.ok) throw new Error('Could not open that file. Please try again.');
  return { bytes: await res.arrayBuffer(), type: res.headers.get('Content-Type') ?? 'application/octet-stream' };
}

/** The pictures among the learner's files, to draw beside their names; a file never changes under its number. */
function useThumbs(app: number, rows: DocumentRow[]): DocumentThumbs {
  const files = rows.flatMap((r) => (r.file?.image ? [r.file] : []));
  return useQueries({
    queries: files.map((f) => ({
      queryKey: [...applicationKey(app), 'file', f.id],
      staleTime: Infinity,
      queryFn: async () => {
        const { bytes, type } = await readFile(app, f.id);
        return localUri(bytes, type, `exam-document-${f.id}.${type === 'image/png' ? 'png' : 'jpg'}`);
      },
    })),
    combine: (results) => Object.fromEntries(results.flatMap((r, i) => (r.data ? [[files[i].id, { uri: r.data }]] : []))),
  });
}

/** A PDF opens in its own tab on the web, and in the phone's share sheet. */
async function openFile(app: number, row: DocumentRow): Promise<void> {
  if (!row.file) return;
  const { bytes, type } = await readFile(app, row.file.id);
  if (isWeb && window.open(await localUri(bytes, type, row.file.name), '_blank')) return;
  const problem = await saveFile(row.file.name, bytes, type);
  if (problem) throw new Error(problem);
}

export function LiveDocuments({ id }: { id: number }) {
  const { wide } = useShell();
  const app = useApplication(id);
  const refresh = useRefreshApplication(id);
  const ask = useAskConsent(id);
  const send = useMutation({ mutationFn: ({ key, file }: { key: string; file: LocalFile }) => sendFile(id, key, file), onSuccess: refresh });
  const open = useMutation({ mutationFn: (row: DocumentRow) => openFile(id, row) });
  const next = useMutation({
    mutationFn: async () => {
      const { error } = await api.PATCH('/api/v1/national-exams/applications/{app}/', { params: { path: { app: id } }, body: { draft_step: 'review' } });
      if (error) throw new Error(error.detail ?? 'Could not save your documents.');
    },
    onSuccess: refresh,
  });
  const page = useMemo(() => (app.data ? adaptDocumentsStep(app.data) : undefined), [app.data]);
  const thumbs = useThumbs(id, page?.rows ?? []);
  if (!page || !app.data) return <Waiting error={app.error?.message} />;
  const live: DocumentsStepLive = {
    reached: reachedOf(app.data),
    sending: send.isPending ? send.variables.key : undefined,
    continuing: next.isPending,
    asking: ask.isPending,
    error: (send.error ?? open.error ?? next.error ?? ask.error)?.message,
    onExams: () => router.push('/learn/exams'),
    onStep: (step) => openStep(id, step),
    onPick: pickFiles,
    onSend: async (key, file) => {
      await send.mutateAsync({ key, file });
      toast(`${file.name} uploaded.`);
    },
    onOpenFile: (row) => open.mutate(row),
    onAskConsent: async () => {
      await ask.mutateAsync();
      toast('We asked your guardian for their consent.');
    },
    // Every file is saved as it goes up, so there is nothing left to send here.
    onSaveDraft: () => {
      toast('Your draft is saved.');
      router.push('/learn/exams');
    },
    onContinue: async () => {
      if (page.editable) await next.mutateAsync();
      openStep(id, 'review');
    },
  };
  return wide ? <DocumentsStepDesk page={page} thumbs={thumbs} live={live} /> : <DocumentsStepPhone page={page} thumbs={thumbs} live={live} />;
}
