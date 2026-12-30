/**
 * My applications in the real app: the approved design (MyApplicationsViews) with the learner's own exam registration
 * and admission applications from the Go API, and its controls replacing a file, sending an application again and
 * withdrawing it.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';

import { useShell } from '@/components/ui';
import { api } from '@/lib/api/client';
import { useNetworkApplications } from '@/lib/network/queries';
import { toast } from '@/lib/toast';

import { openConfirmed, openPass, openVisit } from '../exams/visit/visitLinks';
import { applicationKey, openStep, Waiting } from '../exams/apply/applicationData';
import { openFile, pickFiles, sendFile, useThumbs } from '../exams/apply/documentFiles';
import { type DocumentRow, fileProblem } from '../exams/apply/documentsStep';
import { adaptMyApplications, type MyApplicationsInput } from './myApplications';
import { type ApplicationsTab, type MyApplicationsLive, MyApplicationsDesk, MyApplicationsPhone } from './MyApplicationsViews';

const EXAMS = ['national-exams'] as const;
const listKey = [...EXAMS, 'applications'] as const;

function useExamApplications() {
  return useQuery({
    queryKey: listKey,
    queryFn: async (): Promise<MyApplicationsInput['exams']> => {
      const { data, error } = await api.GET('/api/v1/national-exams/applications/');
      if (error || !data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'Could not load your applications.');
      return data.results;
    },
  });
}

function useTimeline(id: number | null) {
  return useQuery({
    queryKey: [...applicationKey(id ?? 0), 'timeline'],
    enabled: id !== null,
    queryFn: async (): Promise<MyApplicationsInput['timelines'][number]> => {
      const { data, error } = await api.GET('/api/v1/national-exams/applications/{app}/timeline/', { params: { path: { app: id ?? 0 } } });
      if (error || !data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'Could not load what happened to this application.');
      return data.events;
    },
  });
}

/** Sends a file, sends the application again, or withdraws it; each reads the learner's applications again. */
function useActions() {
  const qc = useQueryClient();
  // Everything under the exams key: this list, the application's own pages and the registration page.
  const onSuccess = () => qc.invalidateQueries({ queryKey: EXAMS });
  const replace = useMutation({
    mutationFn: async ({ app, row }: { app: number; row: DocumentRow }) => {
      const [file] = await pickFiles(false);
      if (!file) return;
      const problem = fileProblem(file);
      if (problem) throw new Error(problem);
      await sendFile(app, row.key, file);
      toast(`${file.name} uploaded.`);
    },
    onSuccess,
  });
  const resubmit = useMutation({
    mutationFn: async (app: number) => {
      const { error } = await api.POST('/api/v1/national-exams/applications/{app}/submit/', { params: { path: { app } }, body: { declaration: true } });
      if (error) throw new Error(error.detail ?? 'Could not send your application.');
    },
    onSuccess,
  });
  const withdraw = useMutation({
    mutationFn: async (app: number) => {
      const { error } = await api.POST('/api/v1/national-exams/applications/{app}/withdraw/', { params: { path: { app } } });
      if (error) throw new Error((error as { detail?: string }).detail ?? 'Could not withdraw your application.');
    },
    onSuccess,
  });
  const open = useMutation({ mutationFn: ({ app, row }: { app: number; row: DocumentRow }) => openFile(app, row) });
  return { replace, resubmit, withdraw, open };
}

/** Whether a change went through; when it didn't, the page shows why from the mutation's own error. */
async function wentThrough(work: Promise<unknown>, said: string): Promise<boolean> {
  try {
    await work;
  } catch {
    return false;
  }
  toast(said);
  return true;
}

function Loaded({ exams, admissions, opened, tab }: Pick<MyApplicationsInput, 'exams' | 'admissions'> & { opened?: number; tab?: ApplicationsTab }) {
  const { wide } = useShell();
  // The application the link names, or the one the school is waiting on the learner to correct.
  const [first] = useState(() => (exams.find((a) => a.id === opened) ?? exams.find((a) => a.status === 'returned' || a.status === 'info_required'))?.id ?? null);
  const [open, setOpen] = useState<number | null>(first);
  const timeline = useTimeline(open);
  const act = useActions();
  const page = useMemo(() => adaptMyApplications({ exams, admissions, timelines: open === null || !timeline.data ? {} : { [open]: timeline.data } }), [exams, admissions, open, timeline.data]);
  const thumbs = useThumbs(open ?? 0, page.exams.find((r) => r.id === open)?.detail.documents ?? []);
  const reset = () => [act.replace, act.resubmit, act.withdraw, act.open].forEach((m) => m.reset());
  const live: MyApplicationsLive = {
    sending: act.replace.isPending ? act.replace.variables.row.key : undefined,
    resubmitting: act.resubmit.isPending,
    withdrawing: act.withdraw.isPending,
    error: (act.replace.error ?? act.resubmit.error ?? act.withdraw.error ?? act.open.error ?? timeline.error)?.message,
    onHome: () => router.push('/'),
    onOpen: (id) => {
      reset();
      setOpen(id);
    },
    onReplace: (app, row) => {
      reset();
      act.replace.mutate({ app, row });
    },
    onOpenFile: (app, row) => act.open.mutate({ app, row }),
    onResubmit: (app) => wentThrough(act.resubmit.mutateAsync(app), 'Sent to the school again.'),
    onWithdraw: (app) => wentThrough(act.withdraw.mutateAsync(app), 'Application withdrawn.'),
    onApplication: openStep,
    onVisit: openVisit,
    onPass: (app) => openPass(app),
    onConfirmation: openConfirmed,
    onAdmission: (school) => router.push({ pathname: '/learn/apply', params: { school: String(school) } }),
    onStart: (tab) => router.push(tab === 'exam' ? '/learn/exams' : '/network'),
  };
  const Page = wide ? MyApplicationsDesk : MyApplicationsPhone;
  return <Page page={page} thumbs={thumbs} opened={tab === 'admission' ? null : first} startTab={tab} live={live} />;
}

export function LiveMyApplications({ opened, tab }: { opened?: number; tab?: ApplicationsTab }) {
  const exams = useExamApplications();
  const admissions = useNetworkApplications();
  if (!exams.data || !admissions.data) return <Waiting error={(exams.error ?? admissions.error)?.message} />;
  // A link to another application opens it afresh.
  return <Loaded key={`${tab ?? ''}-${opened ?? 0}`} tab={tab} exams={exams.data} admissions={admissions.data} opened={opened} />;
}
