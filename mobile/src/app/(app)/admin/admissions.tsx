import { AdmissionsDesk, AdmissionsPhone } from '@/features/school/admissions/AdmissionsViews';
import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveAdminWorkspace } from '@/features/school/live/LiveSchoolWorkspace';

function LiveAdmissions() {
  return <LiveAdminWorkspace module="admissions" propKey="admissionsHub" desk={AdmissionsDesk} phone={AdmissionsPhone} loadingLabel="Loading admissions and leads" />;
}

/** Admissions & Leads (`/(school-admin)/admissions`): consent-based inquiries, the pipeline, applications, enrolments and campaigns. */
export default function AdminAdmissionsScreen() {
  return <AdminRoute desk={AdmissionsDesk} phone={AdmissionsPhone} live={LiveAdmissions} title="Admissions & Leads" subtitle="Inquiries, applications, enrolments and campaigns" />;
}
