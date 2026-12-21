import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { adaptCentres } from '@/features/learner/exams/centres/centres';
import { CentresDesk, CentresPhone } from '@/features/learner/exams/centres/CentresViews';
import { LiveCentres } from '@/features/learner/exams/centres/LiveCentres';
import { mockData } from '@/lib/mock';

/** The verified centres for the sitting in `?exam=&year=`, or the first sitting open for registration. */
export default function ExamCentresScreen() {
  const { exam, year } = useLocalSearchParams<{ exam?: string; year?: string }>();
  const { wide } = useShell();
  const mock = useMemo(() => mockData(), []);
  // Real builds run on the API; design builds keep the sample.
  if (!mock) return <LiveCentres exam={exam} year={Number(year) || undefined} />;
  const page = adaptCentres(mock.learner.examRegistration.discover);
  return wide ? <CentresDesk page={page} /> : <CentresPhone page={page} />;
}
