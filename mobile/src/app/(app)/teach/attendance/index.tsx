import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import {
  ATTENDANCE_REF_WIDTH,
  AttendanceDesk,
  AttendancePhone,
} from '@/features/teacher/attendance/AttendanceViews';
import { TeacherPage } from '@/features/teacher/frame/TeacherPage';
import { LiveAttendance } from '@/features/teacher/attendance/LiveAttendance';
import { mockData } from '@/lib/mock';

/** Inventory 43: Post-Class Attendance & Engagement Register (`/(teacher)/attendance/[sessionId]`). */
export default function AttendanceRegisterScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  if (!mock) return <LiveAttendance />;
  const me = mock.teacher.teacherHome.me;
  const r = mock.teacher.attendanceRegister;
  if (!wide) return <AttendancePhone r={r} me={me} />;
  return (
    <TeacherPage refWidth={ATTENDANCE_REF_WIDTH}>
      <AttendanceDesk r={r} me={me} />
    </TeacherPage>
  );
}
