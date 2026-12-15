/**
 * Maple Command › Finance › Enterprise Accounts Receivable in real builds: renders the approved
 * ReceivablesDesk / ReceivablesPhone inside the finance frame on live Go API data.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { FinDesk, type FinMe, FinPhone } from '@/features/command/finance/FinKit';
import {
  RECEIVABLES_PROMO,
  RECEIVABLES_SEARCH,
  type ReceivablesData,
  ReceivablesDesk,
  type ReceivablesLive,
  ReceivablesPhone,
} from '@/features/command/finance/ReceivablesViews';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useMapleReceivables, useReceivableActions } from './receivables-api';
import { receivablesBooks, receivablesCsv } from './receivables-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

function useLive(today: string): ReceivablesLive {
  const act = useReceivableActions();
  return useMemo<ReceivablesLive>(
    () => ({
      ...act,
      exportRows: (rows) => {
        saveCsv(`maple-receivables-${today}.csv`, receivablesCsv(rows, today)).catch(() =>
          toast('Couldn’t save the export. Please try again.'),
        );
      },
    }),
    [act, today],
  );
}

export function LiveReceivables(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleReceivables();
  const me = useMe();
  const unread = useUnreadCount();
  const person: FinMe = {
    name: me.data?.full_name ?? '',
    role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff',
    notifications: unread.data ?? 0,
  };
  const revenue = useMemo(() => (q.data ? receivablesBooks(q.data) : null), [q.data]);
  const live = useLive(revenue?.TODAY ?? '');

  if (revenue) {
    const c: ReceivablesData = { platformFinance: { me: person, revenue } };
    return wide ? <ReceivablesDesk c={c} live={live} /> : <ReceivablesPhone c={c} live={live} />;
  }

  const frame = { platformFinance: { me: person } };
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load enterprise receivables." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading enterprise receivables" />
  );

  return wide ? (
    <FinDesk c={frame} sub="Receivables" search={RECEIVABLES_SEARCH} promo={RECEIVABLES_PROMO}>
      {body}
    </FinDesk>
  ) : (
    <FinPhone c={frame} title="Receivables" subtitle="Institutional contracts, invoices and collections.">
      {body}
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
