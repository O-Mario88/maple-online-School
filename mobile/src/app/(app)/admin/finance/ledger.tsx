import { LedgerDesk, LedgerPhone } from '@/features/school/admin/LedgerViews';
import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveAdminWorkspace } from '@/features/school/live/LiveSchoolWorkspace';

function LiveStudentLedger() {
  return <LiveAdminWorkspace module="ledger" propKey="ledger" desk={LedgerDesk} phone={LedgerPhone} loadingLabel="Loading student ledger" />;
}

/** Immutable Student Fee Sub-Ledger & Mobile-Money Reconciliation, Tier 1 (`/(school-admin)/finance/ledger`). */
export default function LedgerScreen() {
  return <AdminRoute desk={LedgerDesk} phone={LedgerPhone} live={LiveStudentLedger} title="Student Ledger" subtitle="Each student's invoices, payments, adjustments and balance" />;
}
