import { TimetableDesk, TimetablePhone } from '@/features/school/admin/TimetableViews';
import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveAdminWorkspace } from '@/features/school/live/LiveSchoolWorkspace';

function LiveSchoolTimetable() {
  return <LiveAdminWorkspace module="timetable" propKey="timetable" desk={TimetableDesk} phone={TimetablePhone} loadingLabel="Loading school timetable" />;
}

/** Master School Timetable & Zero-Collision Scheduler (`/(school-admin)/timetable`). */
export default function TimetableScreen() {
  return <AdminRoute desk={TimetableDesk} phone={TimetablePhone} live={LiveSchoolTimetable} title="Timetable" subtitle="Teachers, classes and rooms across the week, with no collisions" />;
}
