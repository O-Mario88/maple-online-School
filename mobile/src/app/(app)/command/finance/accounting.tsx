import { LedgerDesk, LedgerPhone } from '@/features/command/finance/LedgerViews';
import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveLedger } from '@/features/command/ledger/LiveLedger';

/** Maple Command › Finance › Corporate General Ledger (`/(command)/finance/accounting`). */
export default function AccountingScreen() {
  return <CommandRoute desk={LedgerDesk} phone={LedgerPhone} live={LiveLedger} title="General Ledger" subtitle="Maple's own books, trial balance and periods" />;
}
