import { JournalDesk, JournalPhone } from '@/features/school/accounting/JournalViews';
import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveAdminAccounting } from '@/features/school/live/LiveSchoolScreens';

function LiveJournals() {
  return <LiveAdminAccounting section="journals" />;
}

/** School admin › Accounting › Journal Entries (`/(school-admin)/finance/journal-entries`). */
export default function JournalEntriesScreen() {
  return <AdminRoute desk={JournalDesk} phone={JournalPhone} live={LiveJournals} title="Journal Entries" subtitle="Double-entry transactions for the school" />;
}
