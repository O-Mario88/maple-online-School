/**
 * Maple Command › Finance › Teacher Payout Approvals, Disbursals & Dispute Center in real builds: the design's own page
 * (PayoutsDesk on a desk, PayoutsPhone on a phone, each in the Command frame) on the payouts from the Go API, with
 * every control going to the API. The signed-in admin is shown in the frame and approves as themselves. While the
 * page loads, or when it doesn't, the frame stays and says so.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { monthRanges } from '@/features/command/invoices/invoices-data';
import { CmdHead, type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { PayoutsDesk, type PayoutsData, type PayoutsLive, PayoutsPhone } from '@/features/command/views/PayoutsViews';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { usePayoutActions, usePayoutsPage } from './payouts-api';
import { payoutsBooks, payoutsCsv } from './payouts-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
const SEARCH = 'Search payouts, teachers, or transaction IDs...';
const TITLE = 'Teacher Payout Approvals, Disbursals & Dispute Center';

function useLive(today: string): PayoutsLive {
  const act = usePayoutActions();
  return useMemo<PayoutsLive>(
    () => ({
      ...act,
      exportRows: (rows) => {
        saveCsv(`maple-payouts-${today}.csv`, payoutsCsv(rows))
          .then(() => toast(`Payouts exported: ${rows.length} payout${rows.length === 1 ? '' : 's'} (CSV).`))
          .catch(() => toast('Couldn’t save the export. Please try again.'));
      },
    }),
    [act, today],
  );
}

export function LivePayouts(_: { title?: string }) {
  const { wide } = useShell();
  const q = usePayoutsPage();
  const me = useMe();
  const unread = useUnreadCount();
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const books = useMemo(() => (q.data ? payoutsBooks(q.data, API_URL) : null), [q.data]);
  const live = useLive(q.data?.as_of ?? '');
  if (books && q.data) {
    const c: PayoutsData = { me: person, ranges: monthRanges(q.data.as_of), finance: books };
    return wide ? <PayoutsDesk c={c} live={live} /> : <PayoutsPhone c={c} live={live} />;
  }
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load the payouts." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading the payouts" />
  );
  return wide ? (
    <CommandDesk me={person} search={SEARCH} active="Finance" sub="Payouts">
      <CmdHead icon="wallet" title={TITLE} subtitle="Approve high-value payouts, track disbursals, manage refunds and disputes, and ensure secure teacher payments." />
      {body}
    </CommandDesk>
  ) : (
    <CommandPhone me={person}>{body}</CommandPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
