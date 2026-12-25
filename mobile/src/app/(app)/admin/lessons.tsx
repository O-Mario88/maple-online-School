import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveLessons } from '@/features/school/lessons/LiveLessons';
import { LessonsDesk, LessonsPhone } from '@/features/school/lessons/LessonsViews';

/** Lessons (`/admin/lessons`): how the school's live lessons are going, who missed or was late, and who came. */
export default function AdminLessonsScreen() {
  return <AdminRoute desk={LessonsDesk} phone={LessonsPhone} live={LiveLessons} title="Lessons" subtitle="Lessons held and missed, punctuality and learners’ attendance" />;
}
