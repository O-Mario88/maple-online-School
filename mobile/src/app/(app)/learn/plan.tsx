/**
 * My Personalized Learning Plan (/learn/plan):
 * the plan on the Go API, or on the sample in a design build. Its Skill Tree is Progress's now, so an old link to it
 * (?tab=progress) opens there, with whatever else the link asked for.
 */
import { Redirect, useLocalSearchParams } from 'expo-router';

import { PersonalizedPlanScreen } from '@/features/learner/plan/PersonalizedPlanScreen';

export default function LearningPlanScreen() {
  const { tab, ...rest } = useLocalSearchParams<{ tab?: string }>();
  if (tab === 'progress') return <Redirect href={{ pathname: '/learn/progress', params: { ...rest, view: 'tree' } }} />;
  return <PersonalizedPlanScreen startTab={typeof tab === 'string' ? tab : undefined} />;
}
