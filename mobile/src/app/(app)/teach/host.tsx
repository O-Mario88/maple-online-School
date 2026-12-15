import { useMemo } from 'react';

import { Maple } from '@/constants/maple';
import { HOST_REF_WIDTH, HostDesk, HostPhone } from '@/features/teacher/host/HostViews';
import { LiveTeacherHostWorkspace } from '@/features/teacher/workspace/LiveTeacherWorkspace';
import { mockData } from '@/lib/mock';
import type { MockData } from '@/mock';

type TeacherHost = MockData['teacher']['teacherHost'];

/** Inventory 42: Maple Live Teacher Host Console (`/(teacher)/live-host/[sessionId]`). */
export default function HostScreen() {
  const mock = useMemo(() => mockData(), []);
  return (
    <LiveTeacherHostWorkspace<TeacherHost>
      refWidth={HOST_REF_WIDTH}
      bg={Maple.blueSelected}
      sample={mock ? { section: mock.teacher.teacherHost, me: mock.teacher.teacherHome.me } : null}
      desk={HostDesk}
      phone={HostPhone}
    />
  );
}
