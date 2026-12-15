import { ReportsDesk, ReportsPhone } from '@/features/command/finance/ReportsViews';
import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveReports } from '@/features/command/reports/LiveReports';

/** Maple Command › Finance › Platform Financial Reports (`/(command)/finance/reports`). */
export default function ReportsScreen() {
  return <CommandRoute desk={ReportsDesk} phone={ReportsPhone} live={LiveReports} title="Financial Reports" subtitle="Auditable statements built from the ledger" />;
}
