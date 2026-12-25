import { useLocalSearchParams } from 'expo-router';

import { JoinClassScreen } from '@/features/learner/join/JoinClassScreen';

/** The link a teacher shares from Class Spaces: maple.school/join/482915. */
export default function JoinByLinkScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <JoinClassScreen code={code} />;
}
