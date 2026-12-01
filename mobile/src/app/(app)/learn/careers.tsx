import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { CompassDesk, CompassPhone } from '@/features/learner/careers/CompassViews';
import { LiveCareerCompass } from '@/features/learner/LiveLearnerScreens';
import { mockData } from '@/lib/mock';

/** Career Compass (Premium): interests, careers, a roadmap, counselor sessions, programs, scholarships, applications, events and communities. */
export default function CareerCompassScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  if (!mock) return <LiveCareerCompass />;
  const props = { cc: mock.learner.careerCompass, avatar: mock.learner.learnerHome.avatar, tab: typeof tab === 'string' ? tab : undefined };
  return wide ? <CompassDesk {...props} /> : <CompassPhone {...props} />;
}
