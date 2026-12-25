/**
 * The Review step in the real app: the approved design (ReviewStepViews) with what the learner's application holds on
 * the Go API, which checks everything again when it is submitted.
 */
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { api } from '@/lib/api/client';
import { toast } from '@/lib/toast';

import { openStep, reachedOf, useApplication, useApplicationCentre, useApplicationSubjects, useRefreshApplication, Waiting } from './applicationData';
import { adaptReviewStep } from './reviewStep';
import { ReviewStepDesk, type ReviewStepLive, ReviewStepPhone } from './ReviewStepViews';

export function LiveReview({ id }: { id: number }) {
  const { wide } = useShell();
  const app = useApplication(id);
  const centre = useApplicationCentre(id);
  const subjects = useApplicationSubjects(id);
  const refresh = useRefreshApplication(id);
  const submit = useMutation({
    mutationFn: async () => {
      const { error } = await api.POST('/api/v1/national-exams/applications/{app}/submit/', { params: { path: { app: id } }, body: { declaration: true } });
      if (error) throw new Error((error as { detail?: string }).detail ?? 'Could not submit your application.');
    },
    onSuccess: refresh,
  });
  const page = useMemo(
    () => (app.data && centre.data && subjects.data ? adaptReviewStep({ application: app.data, centre: centre.data.centre, subjects: subjects.data }) : undefined),
    [app.data, centre.data, subjects.data],
  );
  if (!page || !app.data) return <Waiting error={(app.error ?? centre.error ?? subjects.error)?.message} />;
  const live: ReviewStepLive = {
    reached: reachedOf(app.data),
    submitting: submit.isPending,
    error: submit.error?.message,
    onExams: () => router.push('/learn/exams'),
    onStep: (step) => openStep(id, step),
    onSubmit: async () => {
      await submit.mutateAsync();
      toast('Your preliminary application is with the centre.');
      router.push('/learn/exams');
    },
  };
  return wide ? <ReviewStepDesk page={page} live={live} /> : <ReviewStepPhone page={page} live={live} />;
}
