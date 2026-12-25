/**
 * The Documents step in the real app: the approved design (DocumentsStepViews) with the learner's own files from the
 * Go API. A file goes up as it is chosen, so leaving the page keeps it; only the learner and their centre can read it.
 */
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { api } from '@/lib/api/client';
import type { LocalFile } from '@/lib/network/feedback-media';
import { toast } from '@/lib/toast';

import { openStep, reachedOf, useApplication, useAskConsent, useRefreshApplication, Waiting } from './applicationData';
import { openFile, pickFiles, sendFile, useThumbs } from './documentFiles';
import { adaptDocumentsStep, type DocumentRow } from './documentsStep';
import { DocumentsStepDesk, type DocumentsStepLive, DocumentsStepPhone } from './DocumentsStepViews';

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
