import { Redirect, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { adaptCandidateStep } from '@/features/learner/exams/apply/candidateStep';
import { CandidateStepDesk, CandidateStepPhone } from '@/features/learner/exams/apply/CandidateStepViews';
import { adaptCentreStep } from '@/features/learner/exams/apply/centreStep';
import { CentreStepDesk, CentreStepPhone } from '@/features/learner/exams/apply/CentreStepViews';
import { LiveExamApply } from '@/features/learner/exams/apply/LiveExamApply';
import { adaptSubjectsStep } from '@/features/learner/exams/apply/subjectsStep';
import { SubjectsStepDesk, SubjectsStepPhone } from '@/features/learner/exams/apply/SubjectsStepViews';
import { mockData } from '@/lib/mock';

/** The steps built so far; any other opens the first. */
const STEPS = ['centre', 'candidate', 'subjects'] as const;
type Step = (typeof STEPS)[number];

function SampleStep({ step, wide }: { step: Step; wide: boolean }) {
  const mock = useMemo(() => mockData(), []);
  const sample = mock?.learner.examRegistration;
  if (!sample) return null;
  if (step === 'candidate') {
    const page = adaptCandidateStep(sample.candidateStep);
    return wide ? <CandidateStepDesk page={page} /> : <CandidateStepPhone page={page} />;
  }
  if (step === 'subjects') {
    const page = adaptSubjectsStep(sample.subjectsStep);
    return wide ? <SubjectsStepDesk page={page} /> : <SubjectsStepPhone page={page} />;
  }
  const page = adaptCentreStep(sample.centreStep);
  return wide ? <CentreStepDesk page={page} /> : <CentreStepPhone page={page} />;
}

/** A learner's exam application, one step at a time: `?id=` names their own application, `?step=` the step. */
export default function ExamApplicationScreen() {
  const params = useLocalSearchParams<{ id?: string; step?: string }>();
  const { wide } = useShell();
  const design = useMemo(() => !!mockData(), []);
  const step: Step = (STEPS as readonly string[]).includes(params.step ?? '') ? (params.step as Step) : 'centre';
  // Design builds keep the sample; real builds open the learner's application on the API.
  if (design) return <SampleStep step={step} wide={wide} />;
  const app = Number(params.id);
  if (!Number.isInteger(app) || app <= 0) return <Redirect href="/learn/exams" />;
  return <LiveExamApply id={app} step={step} />;
}
