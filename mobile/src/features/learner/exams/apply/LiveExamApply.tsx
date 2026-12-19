/**
 * The exam application in the real app: the approved step designs (CentreStepViews and the steps after it) drawn
 * with the learner's own application from the Go API, their controls saving it there.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ErrorText, useShell } from '@/components/ui';
import { L } from '@/features/learner/frame/LightFrame';
import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import { examHomeKey, useExamHome } from '../LiveExamHome';
import { adaptCentreStep } from './centreStep';
import { type CentreStepLive, CentreStepDesk, CentreStepPhone } from './CentreStepViews';

type ApiApplication = components['schemas']['ExamApplication'];
type ApiCentre = components['schemas']['ExamApplicationCentre'];

const applicationKey = (id: number) => ['national-exams', 'application', id] as const;

function useApplication(id: number) {
  return useQuery({
    queryKey: applicationKey(id),
    queryFn: async (): Promise<ApiApplication> => {
      const { data, error } = await api.GET('/api/v1/national-exams/applications/{app}/', { params: { path: { app: id } } });
      if (error || !data) throw new Error(error?.detail ?? 'Could not load your application.');
      return data;
    },
  });
}

function useApplicationCentre(id: number) {
  return useQuery({
    queryKey: [...applicationKey(id), 'centre'],
    queryFn: async (): Promise<ApiCentre> => {
      const { data, error } = await api.GET('/api/v1/national-exams/applications/{app}/centre/', { params: { path: { app: id } } });
      if (error || !data) throw new Error(error?.detail ?? 'Could not load your exam centre.');
      return data;
    },
  });
}

/** Saves where the candidate sits and moves the draft on to its next step. */
function useSaveCentre(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (sitting: number | null) => {
      const body = { draft_step: 'candidate', ...(sitting ? { sitting_centre: sitting } : {}) };
      const { error } = await api.PATCH('/api/v1/national-exams/applications/{app}/', { params: { path: { app: id } }, body });
      if (error) throw new Error(error.detail ?? 'Could not save your centre.');
    },
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: applicationKey(id) }), qc.invalidateQueries({ queryKey: examHomeKey })]),
  });
}

function Waiting({ error }: { error?: string }) {
  return (
    <View style={s.center}>
      {error ? <ErrorText message={error} /> : <ActivityIndicator color={L.blue} size="large" accessibilityLabel="Loading your application" />}
    </View>
  );
}

export function LiveExamApply({ id }: { id: number }) {
  const { wide } = useShell();
  const app = useApplication(id);
  const centre = useApplicationCentre(id);
  const home = useExamHome();
  const save = useSaveCentre(id);
  const page = useMemo(
    () => (app.data && centre.data && home.data ? adaptCentreStep({ application: app.data, centre: centre.data, offers: home.data.exams }) : undefined),
    [app.data, centre.data, home.data],
  );
  if (!page) return <Waiting error={(app.error ?? centre.error ?? home.error)?.message} />;
  const live: CentreStepLive = {
    busy: save.isPending,
    error: save.error?.message,
    onExams: () => router.push('/learn/exams'),
    // The Candidate step joins next; until then Continue saves the centre and returns to the registration page.
    onContinue: async (sitting) => {
      if (page.editable) await save.mutateAsync(sitting);
      router.push('/learn/exams');
    },
  };
  return wide ? <CentreStepDesk page={page} live={live} /> : <CentreStepPhone page={page} live={live} />;
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: L.canvas },
});
