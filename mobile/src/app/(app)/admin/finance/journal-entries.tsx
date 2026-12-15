import { JournalDesk, JournalPhone } from '@/features/school/accounting/JournalViews';
import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveJournal } from '@/features/school/live/LiveJournal';

/** School admin › Accounting › Journal Entries (`/(school-admin)/finance/journal-entries`). */
export default function JournalEntriesScreen() {
  return <AdminRoute desk={JournalDesk} phone={JournalPhone} live={LiveJournal} title="Journal Entries" subtitle="Double-entry transactions for the school" />;
}
