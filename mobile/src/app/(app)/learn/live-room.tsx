import { useMemo } from 'react';

import { ClassroomView } from '@/features/classroom/ClassroomView';
import { NoLiveClass } from '@/features/classroom/NoLiveClass';
import { mockData } from '@/lib/mock';

/** Inventory 25: the design of the learner's live room. On a real build a class opens in its own room, from Live Classes. */
export default function LiveRoomScreen() {
  const mock = useMemo(() => mockData(), []);
  return mock ? <ClassroomView room={mock.shared.classroom} /> : <NoLiveClass learner />;
}
