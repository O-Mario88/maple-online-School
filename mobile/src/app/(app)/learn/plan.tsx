/**
 * My Personalized Learning Plan (/learn/plan):
 * Renders the pixel-faithful executive Learning Plan wired to both the live Go API (on :8098)
 * and Uganda NCDC curriculum data (on :8081), including the integrated "My Skill Tree & Progress" tab.
 */
import { useLocalSearchParams } from 'expo-router';

import { PersonalizedPlanScreen } from '@/features/learner/plan/PersonalizedPlanScreen';

export default function LearningPlanScreen() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  return <PersonalizedPlanScreen startTab={typeof tab === 'string' ? tab : undefined} />;
}
