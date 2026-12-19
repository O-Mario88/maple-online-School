import { Redirect, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { adaptCentreStep } from '@/features/learner/exams/apply/centreStep';
import { CentreStepDesk, CentreStepPhone } from '@/features/learner/exams/apply/CentreStepViews';
import { LiveExamApply } from '@/features/learner/exams/apply/LiveExamApply';
import { mockData } from '@/lib/mock';

/** A learner's exam application, one step at a time: `?id=` names their own application. */
export default function ExamApplicationScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const page = useMemo(() => (mock ? adaptCentreStep(mock.learner.examRegistration.centreStep) : undefined), [mock]);
  // Design builds keep the sample; real builds open the learner's application on the API.
  if (page) return wide ? <CentreStepDesk page={page} /> : <CentreStepPhone page={page} />;
  const app = Number(id);
  if (!Number.isInteger(app) || app <= 0) return <Redirect href="/learn/exams" />;
  return <LiveExamApply id={app} />;
}
