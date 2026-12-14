/**
 * Maple Command › Finance › Revenue in real builds: the design's own page (RevenueDesk on a desk, RevenuePhone on a
 * phone, each in the Command frame) on a month of Maple's settlement batches from the Go API, each split into what is
 * held for teachers and Maple's share. Reconciling a batch opens Settlements at its month, where its deposit is
 * matched; the payout and tax reports open their own pages. While the month loads, or when it doesn't, the frame
 * stays and says so.
 */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { CmdHead, type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { type RevenueLive, RevenueDesk, RevenuePhone } from '@/features/command/views/RevenueViews';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useCommandRevenue } from './revenue-api';
import { monthOfRange, revenueBooks, revenueCsv } from './revenue-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
const SEARCH = 'Search transactions, schools, teachers, or reference numbers...';
const TITLE = 'Platform Revenue, Escrow & Commission Ledger';

export function LiveRevenue(_: { title?: string }) {
  const { wide } = useShell();
  const [month, setMonth] = useState<string | null>(null);
  const q = useCommandRevenue(month);
  const me = useMe();
  const unread = useUnreadCount();
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const books = useMemo(() => (q.data ? revenueBooks(q.data) : null), [q.data]);
  const shown = q.data?.month ?? '';
  const live = useMemo<RevenueLive | null>(
    () =>
      books && {
        range: books.range,
        setRange: (range) => setMonth(monthOfRange(range)),
        reconcile: (b) => {
          if (b?.status === 'Settled') return toast(`${b.id} is settled: its deposit is matched and every difference explained.`);
          router.push({ pathname: '/command/finance/settlements', params: { month: shown } } as never);
        },
        exportRows: (rows) => {
          saveCsv(`maple-revenue-${shown}.csv`, revenueCsv(rows))
            .then(() => toast(`Revenue ledger exported: ${rows.length} batch${rows.length === 1 ? '' : 'es'} (CSV).`))
            .catch(() => toast('Couldn’t save the export. Please try again.'));
        },
        refresh: () => {
          void q.refetch().then((r) => toast(r.isError ? 'Couldn’t reload the revenue ledger.' : 'Revenue reloaded from the ledger.'));
        },
        openPayouts: () => router.push('/command/finance/payouts' as never),
        openTax: () => router.push('/command/finance/tax' as never),
      },
    [books, q, shown],
  );
  if (books && live) {
    const c = { me: person, ranges: books.ranges, finance: books };
    return wide ? <RevenueDesk c={c} live={live} /> : <RevenuePhone c={c} live={live} />;
  }
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load the revenue ledger." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading the revenue ledger" />
  );
  return wide ? (
    <CommandDesk me={person} search={SEARCH} active="Finance" sub="Revenue & Escrow">
      <CmdHead icon="database" title={TITLE} subtitle="Reconcile payment settlement batches, track escrowed teacher liabilities, and monitor Maple net revenue." />
      {body}
    </CommandDesk>
  ) : (
    <CommandPhone me={person}>{body}</CommandPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
