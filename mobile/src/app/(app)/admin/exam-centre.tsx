import { ExamCentreDesk, ExamCentrePhone } from '@/features/school/exams/centre/ExamCentreViews';
import { LiveExamCentre } from '@/features/school/exams/centre/LiveExamCentre';
import { AdminRoute } from '@/features/school/kit/AdminRoute';

/** Exam centre setup (`/admin/exam-centre`): the school's examination centre for a sitting, sent to Maple for verification. */
export default function AdminExamCentreScreen() {
  return <AdminRoute desk={ExamCentreDesk} phone={ExamCentrePhone} live={LiveExamCentre} title="Exam centre setup" subtitle="Your examination centre’s details, capacity, documents and dates" />;
}
