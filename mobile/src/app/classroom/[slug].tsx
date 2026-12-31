import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { ClassroomView } from '@/features/classroom/ClassroomView';
import { NoLiveClass } from '@/features/classroom/NoLiveClass';
import { mockData } from '@/lib/mock';

/**
 * Inventory 25: the design of the live classroom: teacher on stage, everyone in the class, chat, notes, transcript and
 * work. On a real build a class opens in its own room, from Live Classes.
 */
export default function ClassroomScreen() {
  const { slug } = useLocalSearchParams<{ slug?: string }>();
  const mock = useMemo(() => mockData(), []);
  const room = mock?.shared.classroom;
  return room && (!slug || slug === room.slug) ? <ClassroomView room={room} /> : <NoLiveClass />;
}
