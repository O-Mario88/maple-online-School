import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { useShell } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import {
  ATTENDANCE_REF_WIDTH,
  AttendanceDesk,
  AttendancePhone,
} from '@/features/teacher/attendance/AttendanceViews';
import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import { LiveAttendance } from '@/features/teacher/attendance/LiveAttendance';
import { mockData } from '@/lib/mock';
import { PageScroll } from '@/components/shell/PageScroll';

/** Inventory 43: Post-Class Attendance & Engagement Register (`/(teacher)/attendance/[sessionId]`). */
export default function AttendanceRegisterScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  if (!mock) return <LiveAttendance />;
  const me = mock.teacher.teacherHome.me;
  const r = mock.teacher.attendanceRegister;
  if (!wide) return <AttendancePhone r={r} me={me} />;
  return (
    <PageScroll style={styles.bg}>
      <RefScale width={width} refWidth={ATTENDANCE_REF_WIDTH}>
        <AttendanceDesk r={r} me={me} />
      </RefScale>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: CANVAS },
});

