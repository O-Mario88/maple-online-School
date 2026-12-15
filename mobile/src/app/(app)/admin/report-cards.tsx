import { ReportCardsDesk, ReportCardsPhone } from '@/features/school/admin/ReportCardViews';
import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveAdminWorkspace } from '@/features/school/live/LiveSchoolWorkspace';

function LiveSchoolReportCards() {
  return <LiveAdminWorkspace module="report_cards" propKey="reportCards" desk={ReportCardsDesk} phone={ReportCardsPhone} loadingLabel="Loading report cards" />;
}

/** Term Examinations, Moderation & Report Card Publisher (`/(school-admin)/report-cards`). */
export default function ReportCardsScreen() {
  return <AdminRoute desk={ReportCardsDesk} phone={ReportCardsPhone} live={LiveSchoolReportCards} title="Report Cards" subtitle="Marks, moderation, approval and signed term transcripts" />;
}
