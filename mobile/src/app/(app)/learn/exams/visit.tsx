import { Redirect, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { LiveVisit } from '@/features/learner/exams/visit/LiveVisit';
import { VisitDesk, VisitPhone } from '@/features/learner/exams/visit/VisitViews';
import { adaptVisit } from '@/features/learner/exams/visit/visit';
import { mockData } from '@/lib/mock';

/** Books or moves the visit in person of the exam application in `?id=`. */
export default function ExamVisitScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { wide } = useShell();
  const mock = useMemo(() => mockData(), []);
  // Real builds run on the API; design builds keep the sample.
  if (!mock) {
    const app = Number(id);
    return Number.isInteger(app) && app > 0 ? <LiveVisit key={app} id={app} /> : <Redirect href="/learn/applications" />;
  }
  const page = adaptVisit(mock.learner.examRegistration.visit.input);
  return wide ? <VisitDesk page={page} /> : <VisitPhone page={page} />;
}
