import { useLocalSearchParams } from 'expo-router';

import { ViewedProgressScreen } from '@/features/learner/progress/ViewedProgressScreen';

/** A learner's Skill Tree and progress, read-only, for their class teacher (/learners/progress/[id]?name=). */
export default function ViewedProgressRoute() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  return <ViewedProgressScreen id={id} name={name} />;
}
