import { Redirect, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { APPLY_STEPS, type ApplyStep } from '@/features/learner/exams/apply/applySteps';
import { adaptCandidateStep } from '@/features/learner/exams/apply/candidateStep';
import { CandidateStepDesk, CandidateStepPhone } from '@/features/learner/exams/apply/CandidateStepViews';
import { adaptCentreStep } from '@/features/learner/exams/apply/centreStep';
import { CentreStepDesk, CentreStepPhone } from '@/features/learner/exams/apply/CentreStepViews';
import { adaptDocumentsStep } from '@/features/learner/exams/apply/documentsStep';
import { DocumentsStepDesk, DocumentsStepPhone } from '@/features/learner/exams/apply/DocumentsStepViews';
import { LiveExamApply } from '@/features/learner/exams/apply/LiveExamApply';
import { adaptReviewStep } from '@/features/learner/exams/apply/reviewStep';
import { ReviewStepDesk, ReviewStepPhone } from '@/features/learner/exams/apply/ReviewStepViews';
import { adaptSubjectsStep } from '@/features/learner/exams/apply/subjectsStep';
import { SubjectsStepDesk, SubjectsStepPhone } from '@/features/learner/exams/apply/SubjectsStepViews';
import { mockData } from '@/lib/mock';


function SampleStep({ step, wide }: { step: ApplyStep; wide: boolean }) {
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
  if (step === 'documents') {
    const page = adaptDocumentsStep(sample.documentsStep);
    return wide ? <DocumentsStepDesk page={page} thumbs={sample.documentThumbs} /> : <DocumentsStepPhone page={page} thumbs={sample.documentThumbs} />;
  }
  if (step === 'review') {
    const page = adaptReviewStep(sample.reviewStep);
    return wide ? <ReviewStepDesk page={page} /> : <ReviewStepPhone page={page} />;
  }
  const page = adaptCentreStep(sample.centreStep);
  return wide ? <CentreStepDesk page={page} /> : <CentreStepPhone page={page} />;
}

/** A learner's exam application, one step at a time: `?id=` names their own application, `?step=` the step. */
export default function ExamApplicationScreen() {
  const params = useLocalSearchParams<{ id?: string; step?: string }>();
  const { wide } = useShell();
  const design = useMemo(() => !!mockData(), []);
  // Any other word opens the first step.
  const step: ApplyStep = (APPLY_STEPS as readonly string[]).includes(params.step ?? '') ? (params.step as ApplyStep) : 'centre';
  // Design builds keep the sample; real builds open the learner's application on the API.
  if (design) return <SampleStep step={step} wide={wide} />;
  const app = Number(params.id);
  if (!Number.isInteger(app) || app <= 0) return <Redirect href="/learn/exams" />;
  return <LiveExamApply id={app} step={step} />;
}
