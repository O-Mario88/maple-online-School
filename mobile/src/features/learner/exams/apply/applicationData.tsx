/**
 * What every step of the live exam application shares: the learner's own application, its centre and its subjects from
 * the Go API, asking the guardian for consent, and moving between steps.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ErrorText } from '@/components/ui';
import { L } from '@/features/learner/frame/LightFrame';
import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import { examHomeKey } from '../LiveExamHome';
import { APPLY_STEPS, type ApplyStep } from './applySteps';
import type { SubjectsStepInput } from './subjectsStep';

type ApiApplication = components['schemas']['ExamApplication'];
type ApiCentre = components['schemas']['ExamApplicationCentre'];

export const applicationKey = (id: number) => ['national-exams', 'application', id] as const;

export function useApplication(id: number) {
  return useQuery({
    queryKey: applicationKey(id),
    queryFn: async (): Promise<ApiApplication> => {
      const { data, error } = await api.GET('/api/v1/national-exams/applications/{app}/', { params: { path: { app: id } } });
      if (error || !data) throw new Error(error?.detail ?? 'Could not load your application.');
      return data;
    },
  });
}

export function useApplicationCentre(id: number) {
  return useQuery({
    queryKey: [...applicationKey(id), 'centre'],
    queryFn: async (): Promise<ApiCentre> => {
      const { data, error } = await api.GET('/api/v1/national-exams/applications/{app}/centre/', { params: { path: { app: id } } });
      if (error || !data) throw new Error(error?.detail ?? 'Could not load your exam centre.');
      return data;
    },
  });
}

/** Reads the application and the registration page again after a change. */
export function useRefreshApplication(id: number) {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: applicationKey(id) }), qc.invalidateQueries({ queryKey: examHomeKey })]);
}

export function useApplicationSubjects(id: number) {
  return useQuery({
    queryKey: [...applicationKey(id), 'subjects'],
    queryFn: async (): Promise<SubjectsStepInput> => {
      const { data, error } = await api.GET('/api/v1/national-exams/applications/{app}/subjects/', { params: { path: { app: id } } });
      if (error || !data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'Could not load your subjects.');
      return data;
    },
  });
}

/** Asks the learner's linked parents for their consent. */
export function useAskConsent(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await api.POST('/api/v1/national-exams/applications/{app}/guardian-consent/', { params: { path: { app: id } } });
      if (error) throw new Error(error.detail ?? 'Could not ask your guardian.');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: applicationKey(id) }),
  });
}

/** The furthest step a draft has reached, from what it saved. */
export function reachedOf(app: ApiApplication): ApplyStep {
  return (APPLY_STEPS as readonly string[]).includes(app.draft_step ?? '') ? (app.draft_step as ApplyStep) : 'centre';
}

/** Opens a step of the application. */
export function openStep(id: number, step: ApplyStep) {
  router.push({ pathname: '/learn/exams/apply', params: step === 'centre' ? { id: String(id) } : { id: String(id), step } });
}

export function Waiting({ error, label = 'Loading your application' }: { error?: string; label?: string }) {
  return (
    <View style={s.center}>
      {error ? <ErrorText message={error} /> : <ActivityIndicator color={L.blue} size="large" accessibilityLabel={label} />}
    </View>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: L.canvas },
});
