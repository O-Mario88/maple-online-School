import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveRecruitment } from '@/features/school/recruitment/LiveRecruitment';
import { RecruitmentDesk, RecruitmentPhone } from '@/features/school/recruitment/RecruitmentViews';

/** Recruitment & transitions (`/admin/recruitment`): who is finding, applying to and joining the school. */
export default function AdminRecruitmentScreen() {
  return <AdminRoute desk={RecruitmentDesk} phone={RecruitmentPhone} live={LiveRecruitment} title="Recruitment & transitions" subtitle="Prospective learners, offers of a place and confirmed enrolments" />;
}
