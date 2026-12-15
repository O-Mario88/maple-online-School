import { useMemo } from 'react';

import {
  ATTENDANCE_REF_WIDTH,
  AttendanceDesk,
  AttendancePhone,
} from '@/features/teacher/attendance/AttendanceViews';
import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import { LiveTeacherWorkspace } from '@/features/teacher/workspace/LiveTeacherWorkspace';
import { mockData } from '@/lib/mock';
import type { AttendanceRegister } from '@/mock/teacher-attendance';

/** Inventory 43: Post-Class Attendance & Engagement Register (`/(teacher)/attendance/[sessionId]`). */
export default function AttendanceRegisterScreen() {
  const mock = useMemo(() => mockData(), []);
  return (
    <LiveTeacherWorkspace<AttendanceRegister>
      module="attendance"
      refWidth={ATTENDANCE_REF_WIDTH}
      bg={CANVAS}
      loadingLabel="Loading attendance register"
      sample={mock ? { section: mock.teacher.attendanceRegister, me: mock.teacher.teacherHome.me } : null}
      renderDesk={(r, me) => <AttendanceDesk r={r} me={me} />}
      renderPhone={(r, me) => <AttendancePhone r={r} me={me} />}
    />
  );
}
