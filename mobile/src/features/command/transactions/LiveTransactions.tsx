/**
 * Maple Command › Finance › Payment Transactions Centre in real builds: the design's own page (TransactionsDesk on a
 * desk, TransactionsPhone on a phone, each in its finance frame) on Maple's payments from the Go API, with every
 * control going to the API. The signed-in admin is shown in the frame. While the payments load, or when they don't,
 * the frame stays and says so.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { FinDesk, type FinMe, FinPhone } from '@/features/command/finance/FinKit';
import { TRANSACTIONS_PROMO, TRANSACTIONS_SEARCH, type TransactionsLive, TransactionsDesk, TransactionsPhone, type TxnsData } from '@/features/command/finance/TransactionsViews';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useCommandTransactions, useTransactionActions } from './transactions-api';
import { transactionsBooks, transactionsCsv } from './transactions-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

function useLive(today: string): TransactionsLive {
  const act = useTransactionActions();
  return useMemo<TransactionsLive>(
    () => ({
      ...act,
      exportRows: (rows) => {
        saveCsv(`maple-transactions-${today}.csv`, transactionsCsv(rows))
          .then(() => toast(`Transactions exported: ${rows.length} payment${rows.length === 1 ? '' : 's'} (CSV).`))
          .catch(() => toast('Couldn’t save the export. Please try again.'));
      },
    }),
    [act, today],
  );
}

export function LiveTransactions(_: { title?: string }) {
  const { wide } = useShell();
  const q = useCommandTransactions();
  const me = useMe();
  const unread = useUnreadCount();
  const person: FinMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const books = useMemo(() => (q.data ? transactionsBooks(q.data, API_URL) : null), [q.data]);
  const live = useLive(books?.window?.today ?? '');
  if (books) {
    const c: TxnsData = { platformFinance: { me: person, payments: books } };
    return wide ? <TransactionsDesk c={c} live={live} /> : <TransactionsPhone c={c} live={live} />;
  }
  const frame = { platformFinance: { me: person } };
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load Maple’s payments." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading Maple’s payments" />
  );
  return wide ? (
    <FinDesk c={frame} sub="Transactions" search={TRANSACTIONS_SEARCH} promo={TRANSACTIONS_PROMO}>
      {body}
    </FinDesk>
  ) : (
    <FinPhone c={frame} title="Transactions" subtitle="Every payment across Stripe, Flutterwave, Paystack, Mobile Money, Pesapal and banks.">
      {body}
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
