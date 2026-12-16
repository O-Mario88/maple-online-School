import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { CounselingCall, LiveCounselingCall } from '@/features/learner/careers/CounselingCall';
import { mockData } from '@/lib/mock';

/** A one-to-one counseling call (`/counseling/:session`), full screen, outside the app shell. */
export default function CounselingCallScreen() {
  const { session } = useLocalSearchParams<{ session: string }>();
  const mock = useMemo(() => mockData(), []);
  // Real builds draw the session from the API and join its private video room once it opens.
  if (!mock) return <LiveCounselingCall sessionId={String(session)} />;
  return <CounselingCall cc={mock.learner.careerCompass} sessionId={String(session)} />;
}
