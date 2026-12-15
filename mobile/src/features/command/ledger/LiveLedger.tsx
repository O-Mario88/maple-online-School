/**
 * Maple Command › Finance › Corporate General Ledger in real builds: renders the approved
 * LedgerDesk / LedgerPhone inside the finance frame on live Go API data.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { FinDesk, type FinMe, FinPhone } from '@/features/command/finance/FinKit';
import {
  LEDGER_PROMO,
  LEDGER_SEARCH,
  type LedgerData,
  LedgerDesk,
  type LedgerLive,
  LedgerPhone,
} from '@/features/command/finance/LedgerViews';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useLedgerActions, useMapleLedger } from './ledger-api';
import { ledgerBooks, ledgerCsv } from './ledger-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

function useLive(today: string): LedgerLive {
  const act = useLedgerActions();
  return useMemo<LedgerLive>(
    () => ({
      ...act,
      exportRows: (rows) => {
        saveCsv(`maple-general-ledger-${today}.csv`, ledgerCsv(rows)).catch(() =>
          toast('Couldn’t save the export. Please try again.'),
        );
      },
    }),
    [act, today],
  );
}

export function LiveLedger(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleLedger();
  const me = useMe();
  const unread = useUnreadCount();
  const person: FinMe = {
    name: me.data?.full_name ?? '',
    role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff',
    notifications: unread.data ?? 0,
  };
  const ledger = useMemo(() => (q.data ? ledgerBooks(q.data) : null), [q.data]);
  const live = useLive(ledger?.TODAY ?? '');

  if (ledger && q.data) {
    const c: LedgerData = {
      platformFinance: {
        me: person,
        ledger,
        corporate: { preparer: q.data.preparer, approvers: q.data.approvers },
      },
    };
    return wide ? <LedgerDesk c={c} live={live} /> : <LedgerPhone c={c} live={live} />;
  }

  const frame = { platformFinance: { me: person } };
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load Maple’s general ledger." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading Maple’s general ledger" />
  );

  return wide ? (
    <FinDesk c={frame} sub="Accounting" search={LEDGER_SEARCH} promo={LEDGER_PROMO}>
      {body}
    </FinDesk>
  ) : (
    <FinPhone c={frame} title="General Ledger" subtitle="Maple's own books: journals, trial balance and periods.">
      {body}
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
