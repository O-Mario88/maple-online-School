import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { ClassroomView } from '@/features/classroom/ClassroomView';
import { sessionIdOf } from '@/features/classroom/live-classroom';
import { LiveClassroom } from '@/features/classroom/LiveClassroom';
import { mockData } from '@/lib/mock';

/**
 * Inventory 25: Learner Live Session Interface (active live lesson or bootcamp using LiveKit). A real build
 * opens the live session named by `?session=` and its way into the video room.
 */
export default function LiveRoomScreen() {
  const { session } = useLocalSearchParams<{ session?: string }>();
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveClassroom id={sessionIdOf(session)} />;
  return <ClassroomView room={mock.shared.classroom} />;
}
