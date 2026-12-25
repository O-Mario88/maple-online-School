import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveProspectusEditor } from '@/features/school/prospectus/LiveProspectusEditor';
import { ProspectusEditorDesk, ProspectusEditorPhone } from '@/features/school/prospectus/ProspectusViews';

/** Edit School Prospectus (`/admin/school-prospectus`): the school's public profile, prepared as a draft and sent to Maple. */
export default function AdminSchoolProspectusScreen() {
  return <AdminRoute desk={ProspectusEditorDesk} phone={ProspectusEditorPhone} live={LiveProspectusEditor} title="Edit School Prospectus" subtitle="Your public profile, results, projects, files and facilities" />;
}
