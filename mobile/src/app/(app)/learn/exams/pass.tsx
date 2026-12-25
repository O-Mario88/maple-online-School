import { Redirect, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { LivePass } from '@/features/learner/exams/visit/LiveVisit';
import { PassDesk, PassPhone } from '@/features/learner/exams/visit/PassViews';
import { adaptPass } from '@/features/learner/exams/visit/visit';
import { mockData } from '@/lib/mock';

/** The pass for the booked visit of the exam application in `?id=`. */
export default function ExamPassScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { wide } = useShell();
  const mock = useMemo(() => mockData(), []);
  // Real builds run on the API; design builds keep the sample.
  if (!mock) {
    const app = Number(id);
    return Number.isInteger(app) && app > 0 ? <LivePass key={app} id={app} /> : <Redirect href="/learn/applications" />;
  }
  const page = adaptPass(mock.learner.examRegistration.visit.input);
  return wide ? <PassDesk page={page} /> : <PassPhone page={page} />;
}
