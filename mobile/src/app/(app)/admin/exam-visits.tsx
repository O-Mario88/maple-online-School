import { ExamVisitsDesk, ExamVisitsPhone } from '@/features/school/exams/visits/ExamVisitsViews';
import { LiveExamVisits } from '@/features/school/exams/visits/LiveExamVisits';
import { AdminRoute } from '@/features/school/kit/AdminRoute';

/** Physical verification (`/admin/exam-visits`): the candidates who come with their originals, and their registration. */
export default function AdminExamVisitsScreen() {
  return <AdminRoute desk={ExamVisitsDesk} phone={ExamVisitsPhone} live={LiveExamVisits} title="Physical verification" subtitle="Check in the candidates who come with their original documents" />;
}
