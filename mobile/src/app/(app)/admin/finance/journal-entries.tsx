import { JournalDesk, JournalPhone } from '@/features/school/accounting/JournalViews';
import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveAdminWorkspace } from '@/features/school/live/LiveSchoolWorkspace';

function LiveJournals() {
  return <LiveAdminWorkspace module="accounting" propKey="accounting" desk={JournalDesk} phone={JournalPhone} loadingLabel="Loading journal entries" />;
}

/** School admin › Accounting › Journal Entries (`/(school-admin)/finance/journal-entries`). */
export default function JournalEntriesScreen() {
  return <AdminRoute desk={JournalDesk} phone={JournalPhone} live={LiveJournals} title="Journal Entries" subtitle="Double-entry transactions for the school" />;
}
