import { ExamReviewDesk, ExamReviewPhone } from '@/features/school/exams/review/ExamReviewViews';
import { LiveExamReview } from '@/features/school/exams/review/LiveExamReview';
import { AdminRoute } from '@/features/school/kit/AdminRoute';

/** Examination applications (`/admin/exam-applications`): the candidates to review, one of them open (`?application=`). */
export default function AdminExamApplicationsScreen() {
  return <AdminRoute desk={ExamReviewDesk} phone={ExamReviewPhone} live={LiveExamReview} title="Examination applications" subtitle="Review the applications sent to your examination centre" />;
}
