import { Redirect, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { adaptConfirmed } from '@/features/learner/exams/confirmed/confirmed';
import { ConfirmedDesk, ConfirmedPhone } from '@/features/learner/exams/confirmed/ConfirmedViews';
import { LiveConfirmed } from '@/features/learner/exams/confirmed/LiveConfirmed';
import { mockData } from '@/lib/mock';

/** The confirmed registration of the exam application in `?id=`. */
export default function ExamConfirmedScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { wide } = useShell();
  const mock = useMemo(() => mockData(), []);
  // Real builds run on the API; design builds keep the sample.
  if (!mock) {
    const app = Number(id);
    return Number.isInteger(app) && app > 0 ? <LiveConfirmed key={app} id={app} /> : <Redirect href="/learn/applications" />;
  }
  const { input, photo } = mock.learner.examRegistration.confirmed;
  const page = adaptConfirmed(input);
  return wide ? <ConfirmedDesk page={page} photo={photo} /> : <ConfirmedPhone page={page} photo={photo} />;
}
