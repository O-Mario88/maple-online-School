/**
 * The exam application in the real app: the approved step designs (CentreStepViews and the steps after it) drawn
 * with the learner's own application from the Go API, their controls saving it there.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ErrorText, useShell } from '@/components/ui';
import { L } from '@/features/learner/frame/LightFrame';
import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { toast } from '@/lib/toast';

import { examHomeKey, useExamHome } from '../LiveExamHome';
import { APPLY_STEPS, type ApplyStep } from './ApplyFrame';
import { adaptCandidateStep, type CandidateForm, candidatePatch } from './candidateStep';
import { type CandidateStepLive, CandidateStepDesk, CandidateStepPhone } from './CandidateStepViews';
import { adaptCentreStep } from './centreStep';
import { type CentreStepLive, CentreStepDesk, CentreStepPhone } from './CentreStepViews';
import { type AcademicHistory, adaptSubjectsStep, historyPatch, type SubjectsStepInput } from './subjectsStep';
import { SubjectsStepDesk, type SubjectsStepLive, SubjectsStepPhone } from './SubjectsStepViews';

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

/** Saves the candidate's details; with a next step, moves the draft on to it. */
function useSaveCandidate(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ form, next }: { form: CandidateForm; next?: ApplyStep }) => {
      const body = { ...candidatePatch(form), ...(next ? { draft_step: next } : {}) };
      const { error } = await api.PATCH('/api/v1/national-exams/applications/{app}/', { params: { path: { app: id } }, body });
      if (error) throw new Error(error.detail ?? 'Could not save your details.');
    },
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: applicationKey(id) }), qc.invalidateQueries({ queryKey: examHomeKey })]),
  });
}

function useApplicationSubjects(id: number) {
  return useQuery({
    queryKey: [...applicationKey(id), 'subjects'],
    queryFn: async (): Promise<SubjectsStepInput> => {
      const { data, error } = await api.GET('/api/v1/national-exams/applications/{app}/subjects/', { params: { path: { app: id } } });
      if (error || !data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'Could not load your subjects.');
      return data;
    },
  });
}

/** Saves the subjects and moves the draft on to its Documents step; the API refuses a choice that isn't eligible. */
function useSaveSubjects(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (subjects: string[]) => {
      const { error } = await api.PATCH('/api/v1/national-exams/applications/{app}/', { params: { path: { app: id } }, body: { subjects, draft_step: 'documents' } });
      if (error) throw new Error(error.detail ?? 'Could not save your subjects.');
    },
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: applicationKey(id) }), qc.invalidateQueries({ queryKey: examHomeKey })]),
  });
}

/** Saves the last level the candidate completed. */
function useSaveHistory(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (history: AcademicHistory) => {
      const { error } = await api.PATCH('/api/v1/national-exams/applications/{app}/', { params: { path: { app: id } }, body: { academic: historyPatch(history) } });
      if (error) throw new Error(error.detail ?? 'Could not save your academic history.');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: applicationKey(id) }),
  });
}

/** Asks the learner's linked parents for their consent. */
function useAskConsent(id: number) {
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
function reachedOf(app: ApiApplication): ApplyStep {
  return (APPLY_STEPS as readonly string[]).includes(app.draft_step ?? '') ? (app.draft_step as ApplyStep) : 'centre';
}

/** Opens a step of the application. */
function openStep(id: number, step: ApplyStep) {
  router.push({ pathname: '/learn/exams/apply', params: step === 'centre' ? { id: String(id) } : { id: String(id), step } });
}

function Waiting({ error }: { error?: string }) {
  return (
    <View style={s.center}>
      {error ? <ErrorText message={error} /> : <ActivityIndicator color={L.blue} size="large" accessibilityLabel="Loading your application" />}
    </View>
  );
}

function LiveCandidate({ id }: { id: number }) {
  const { wide } = useShell();
  const app = useApplication(id);
  const save = useSaveCandidate(id);
  const ask = useAskConsent(id);
  const [moving, setMoving] = useState(false);
  const page = useMemo(() => (app.data ? adaptCandidateStep(app.data) : undefined), [app.data]);
  if (!page || !app.data) return <Waiting error={app.error?.message} />;
  const live: CandidateStepLive = {
    reached: reachedOf(app.data),
    saving: save.isPending && !moving,
    continuing: moving,
    asking: ask.isPending,
    error: save.error?.message,
    consentError: ask.error?.message,
    onExams: () => router.push('/learn/exams'),
    onStep: (step) => openStep(id, step),
    onSave: async (form) => {
      await save.mutateAsync({ form });
      toast('Draft saved.');
    },
    onAskConsent: async () => {
      await ask.mutateAsync();
      toast('We asked your guardian for their consent.');
    },
    onContinue: async (form) => {
      setMoving(true);
      try {
        if (page.editable) await save.mutateAsync({ form, next: 'subjects' });
        openStep(id, 'subjects');
      } finally {
        setMoving(false);
      }
    },
  };
  // A remount after a save shows what the server kept.
  return wide ? <CandidateStepDesk key={app.dataUpdatedAt} page={page} live={live} /> : <CandidateStepPhone key={app.dataUpdatedAt} page={page} live={live} />;
}

function LiveSubjects({ id }: { id: number }) {
  const { wide } = useShell();
  const app = useApplication(id);
  const subjects = useApplicationSubjects(id);
  const save = useSaveSubjects(id);
  const history = useSaveHistory(id);
  const page = useMemo(() => (subjects.data ? adaptSubjectsStep(subjects.data) : undefined), [subjects.data]);
  if (!page || !app.data) return <Waiting error={(app.error ?? subjects.error)?.message} />;
  const live: SubjectsStepLive = {
    reached: reachedOf(app.data),
    continuing: save.isPending,
    savingHistory: history.isPending,
    error: save.error?.message,
    historyError: history.error?.message,
    onExams: () => router.push('/learn/exams'),
    onStep: (step) => openStep(id, step),
    onSaveHistory: async (h) => {
      await history.mutateAsync(h);
      toast('Academic history saved.');
    },
    // The Documents step joins next; until then Continue saves the choice and returns to the registration page.
    onContinue: async (chosen) => {
      if (page.editable) await save.mutateAsync(chosen);
      router.push('/learn/exams');
    },
  };
  return wide ? <SubjectsStepDesk page={page} live={live} /> : <SubjectsStepPhone page={page} live={live} />;
}

export function LiveExamApply({ id, step }: { id: number; step: ApplyStep }) {
  if (step === 'subjects') return <LiveSubjects id={id} />;
  return step === 'candidate' ? <LiveCandidate id={id} /> : <LiveCentre id={id} />;
}

function LiveCentre({ id }: { id: number }) {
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
    reached: app.data ? reachedOf(app.data) : undefined,
    onExams: () => router.push('/learn/exams'),
    onStep: (step) => openStep(id, step),
    onContinue: async (sitting) => {
      if (page.editable) await save.mutateAsync(sitting);
      openStep(id, 'candidate');
    },
  };
  return wide ? <CentreStepDesk page={page} live={live} /> : <CentreStepPhone page={page} live={live} />;
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: L.canvas },
});
