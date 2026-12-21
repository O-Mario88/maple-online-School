import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { adaptCompare, comparedIds } from '@/features/learner/exams/centres/compare';
import { CompareDesk, ComparePhone } from '@/features/learner/exams/centres/CompareViews';
import { LiveCompare } from '@/features/learner/exams/centres/LiveCompare';
import { mockData } from '@/lib/mock';

/** Two to four schools side by side, `?ids=1,3,4`, for the sitting in `?exam=&year=` or the first one open. */
export default function CompareSchoolsScreen() {
  const { exam, year, ids } = useLocalSearchParams<{ exam?: string; year?: string; ids?: string }>();
  const { wide } = useShell();
  const mock = useMemo(() => mockData(), []);
  // Real builds run on the API; design builds keep the sample.
  if (!mock) return <LiveCompare exam={exam} year={Number(year) || undefined} ids={comparedIds(ids)} />;
  const page = adaptCompare(mock.learner.examRegistration.compare);
  return wide ? <CompareDesk page={page} /> : <ComparePhone page={page} />;
}
