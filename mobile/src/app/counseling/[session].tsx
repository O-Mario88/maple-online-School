import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { CounselingCall, LiveCounselingCall } from '@/features/learner/careers/CounselingCall';
import { sampleFromToday } from '@/features/learner/careers/useCompass';
import { mockData } from '@/lib/mock';

/** A one-to-one counseling call (`/counseling/:session`), full screen, outside the app shell. */
export default function CounselingCallScreen() {
  const { session } = useLocalSearchParams<{ session: string }>();
  const mock = useMemo(() => mockData(), []);
  const cc = useMemo(() => (mock ? sampleFromToday(mock.learner.careerCompass) : null), [mock]);
  // Real builds draw the session from the API and join its private video room once it opens.
  if (!cc) return <LiveCounselingCall sessionId={String(session)} />;
  return <CounselingCall cc={cc} sessionId={String(session)} />;
}
