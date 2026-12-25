import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import {
  ATTENDANCE_REF_WIDTH,
  AttendanceDesk,
  AttendancePhone,
} from '@/features/teacher/attendance/AttendanceViews';
import { TeacherPage } from '@/features/teacher/frame/TeacherPage';
import { LiveAttendance } from '@/features/teacher/attendance/LiveAttendance';
import { DESIGN_DATA, MOCK_DATA, mockData } from '@/lib/mock';

/** Inventory 43: Post-Class Attendance & Engagement Register (`/(teacher)/attendance/[sessionId]`). */
export default function AttendanceRegisterScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { questions } = useLocalSearchParams<{ questions?: string }>();
  // The recording's questions, which wait for Edwin's approval, on real data in design builds only.
  const onRealData = questions === 'on' && DESIGN_DATA && !MOCK_DATA;
  if (!mock || onRealData) return <LiveAttendance />;
  const me = mock.teacher.teacherHome.me;
  const r = mock.teacher.attendanceRegister;
  if (!wide) return <AttendancePhone r={r} me={me} />;
  return (
    <TeacherPage refWidth={ATTENDANCE_REF_WIDTH}>
      <AttendanceDesk r={r} me={me} />
    </TeacherPage>
  );
}
