/**
 * Maple Command › Platform Revenue, Escrow & Commission Ledger in real builds: renders the
 * approved RevenueDesk / RevenuePhone inside CommandDesk on live Go API + PostgreSQL data.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import {
  REVENUE_SEARCH,
  type RevenueData,
  RevenueDesk,
  type RevenueLive,
  RevenuePhone,
} from '@/features/command/views/RevenueViews';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useMapleRevenue, useRevenueActions } from './revenue-api';
import { payoutReportCsv, revenueBooks, revenueLedgerCsv } from './revenue-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

export function LiveRevenue(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleRevenue();
  const act = useRevenueActions();
  const me = useMe();
  const unread = useUnreadCount();
  const person: CmdMe = {
    name: me.data?.full_name ?? '',
    role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff',
    notifications: unread.data ?? 0,
  };
  const mapped = useMemo(() => (q.data ? revenueBooks(q.data) : null), [q.data]);
  const live = useMemo<RevenueLive | undefined>(() => {
    if (!mapped) return undefined;
    return {
      reconcileBatch: act.reconcileBatch,
      reconcileLatest: act.reconcileLatest,
      refresh: async () => {
        await q.refetch();
      },
      exportLedger: () => {
        saveCsv('maple-revenue-ledger.csv', revenueLedgerCsv(mapped.finance.batches)).catch(
          () => toast('Couldn’t save the ledger export. Please try again.'),
        );
      },
      exportPayoutReport: () => {
        saveCsv('maple-teacher-escrow-report.csv', payoutReportCsv(mapped.finance.batches)).catch(
          () => toast('Couldn’t save the payout report. Please try again.'),
        );
      },
    };
  }, [mapped, act, q]);

  if (mapped && live) {
    const c: RevenueData = {
      me: person,
      ranges: mapped.ranges,
      finance: mapped.finance,
    };
    return wide ? <RevenueDesk c={c} live={live} /> : <RevenuePhone c={c} live={live} />;
  }

  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load platform revenue ledger." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading platform revenue ledger" />
  );

  return wide ? (
    <CommandDesk me={person} search={REVENUE_SEARCH} active="Finance" sub="Revenue & Escrow">
      {body}
    </CommandDesk>
  ) : (
    <CommandPhone me={person}>{body}</CommandPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
