import { AttendanceDesk, AttendancePhone } from '@/features/school/admin/AttendanceViews';
import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveAdminWorkspace } from '@/features/school/live/LiveSchoolWorkspace';

function LiveAttendance() {
  return <LiveAdminWorkspace module="attendance" propKey="attendance" desk={AttendanceDesk} phone={AttendancePhone} loadingLabel="Loading attendance monitor" />;
}

export default function AttendanceScreen() {
  return <AdminRoute desk={AttendanceDesk} phone={AttendancePhone} live={LiveAttendance} title="Attendance & QR" subtitle="Gate check-in and check-out, lesson punctuality and exceptions" />;
}
