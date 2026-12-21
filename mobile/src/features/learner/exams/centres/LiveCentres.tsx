/**
 * Discover Exam Centres in the real app: the approved design (CentresViews) on the verified centres of a sitting from
 * the Go API, saving a centre, measuring distances from a district, and starting the learner's one application.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { type ReactElement, useMemo, useState } from 'react';

import { useShell } from '@/components/ui';
import { api, API_URL } from '@/lib/api/client';
import { useSetSaved } from '@/lib/network/queries';
import { toast } from '@/lib/toast';

import { openStep, Waiting } from '../apply/applicationData';
import type { ExamHomeChoice } from '../examHome';
import { useExamHome } from '../LiveExamHome';
import { adaptCentres, type Centre, type CentresInput } from './centres';
import { type CentresLive, CentresDesk, CentresPhone } from './CentresViews';

const EXAMS = ['national-exams'] as const;
export const why = (error: unknown, otherwise: string) => (error as { detail?: string } | undefined)?.detail ?? otherwise;

export function useCentres(exam: string, year: number, near: string) {
  return useQuery({
    queryKey: [...EXAMS, 'centres', exam, year, near],
    // A new district keeps the list in place while its distances arrive.
    placeholderData: (before) => before,
    queryFn: async (): Promise<Omit<CentresInput, 'choice'>> => {
      const { data, error } = await api.GET('/api/v1/national-exams/centres/', { params: { query: { exam, year, ...(near ? { near } : {}) } } });
      if (error || !data) throw new Error(why(error, 'Could not load the exam centres.'));
      return data;
    },
  });
}

export function useStart(choice: ExamHomeChoice) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (school: number) => {
      const { data, error } = await api.POST('/api/v1/national-exams/applications/', { body: { exam: choice.exam, year: choice.year ?? 0, category: 'private', school } });
      if (error || !data) throw new Error(why(error, 'Could not start your application.'));
      return data.id;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: EXAMS }),
  });
}

function LoadedCentres({ choice }: { choice: Sitting }) {
  const { wide } = useShell();
  const qc = useQueryClient();
  const [near, setNear] = useState('');
  const centres = useCentres(choice.exam, choice.year, near);
  const save = useSetSaved();
  const start = useStart(choice);
  const page = useMemo(() => (centres.data ? adaptCentres({ ...centres.data, choice }, API_URL) : undefined), [centres.data, choice]);
  if (!page) return <Waiting label="Loading the exam centres" error={centres.error?.message} />;
  const live: CentresLive = {
    applying: start.isPending,
    saving: save.isPending ? save.variables.id : undefined,
    error: start.error?.message ?? save.error?.message ?? centres.error?.message,
    onHome: () => router.push('/learn'),
    onExams: () => router.push('/learn/exams'),
    onCountry: () => router.push('/learn/exams/directory'),
    onNear: setNear,
    onSave: (centre: Centre, on) =>
      save.mutate(
        { id: centre.id, on },
        {
          onSuccess: () => {
            toast(on ? `${centre.name} saved to your shortlist.` : `${centre.name} removed from your shortlist.`);
            void qc.invalidateQueries({ queryKey: EXAMS });
          },
        },
      ),
    onDetails: (centre) => router.push({ pathname: '/learn/exams/schools/[slug]', params: { slug: centre.slug } }),
    onCompare: (centres) => router.push({ pathname: '/learn/exams/compare', params: { exam: choice.exam, year: String(choice.year), ids: centres.map((c) => c.id).join(',') } }),
    onApply: (centre) => start.mutate(centre.id, { onSuccess: (id) => openStep(id, 'centre') }),
    onApplication: (id) => router.push({ pathname: '/learn/applications', params: { application: String(id) } }),
  };
  return wide ? <CentresDesk page={page} live={live} /> : <CentresPhone page={page} live={live} />;
}

export type Sitting = ExamHomeChoice & { year: number };

/** The sitting in the address, or the first one open to register for. */
export function useSitting(exam?: string, year?: number): { sitting?: Sitting; waiting: ReactElement | null } {
  const home = useExamHome();
  const sitting = useMemo(() => {
    const exams = home.data?.exams ?? [];
    const found = exams.find((e) => e.code === exam && (!year || e.years.includes(year))) ?? exams.find((e) => e.years.length > 0);
    const open = found && (year && found.years.includes(year) ? year : found.years[0]);
    return found && open ? { country: found.country, board: found.board, exam: found.code, year: open } : undefined;
  }, [home.data, exam, year]);
  if (!home.data) return { waiting: <Waiting label="Loading the exam centres" error={home.error?.message} /> };
  if (!sitting) return { waiting: <Waiting error="No examination is open for registration now." /> };
  return { sitting, waiting: null };
}

export function LiveCentres({ exam, year }: { exam?: string; year?: number }) {
  const { sitting, waiting } = useSitting(exam, year);
  return sitting ? <LoadedCentres key={`${sitting.exam}-${sitting.year}`} choice={sitting} /> : waiting;
}
