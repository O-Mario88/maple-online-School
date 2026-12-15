import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { LivePlan } from '@/features/learner/LiveLearnerScreens';
import { PlanDesk, PlanPhone } from '@/features/learner/plan/PlanViews';
import { mockData } from '@/lib/mock';

/** My Personalized Learning Plan: the learner's goal, journey, subjects, career path, this week's focus and what to watch next. */
export default function LearningPlanScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  if (!mock) return <LivePlan />;
  const props = { plan: mock.learner.learnerPlan, lessons: mock.learner.videoHub.lessons, avatar: mock.learner.learnerHome.avatar, tab: typeof tab === 'string' ? tab : undefined };
  return wide ? <PlanDesk {...props} /> : <PlanPhone {...props} />;
}
