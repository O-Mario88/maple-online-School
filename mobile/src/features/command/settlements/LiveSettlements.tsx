/**
 * Maple Command › Finance › Settlement Reconciliation in real builds: the design's own page (SettlementsDesk on a
 * desk, SettlementsPhone on a phone, each in its finance frame) on Maple's settlement batches from the Go API, with
 * every control going to the API. The signed-in admin is shown in the frame. While the batches load, or when they
 * don't, the frame stays and says so.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { FinDesk, type FinMe, FinPhone } from '@/features/command/finance/FinKit';
import { SETTLEMENTS_PROMO, SETTLEMENTS_SEARCH, SettlementsDesk, SettlementsPhone, type SettlementsData } from '@/features/command/finance/SettlementsViews';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';

import { useCommandSettlements, useSettlementActions } from './settlements-api';
import { settlementsBooks } from './settlements-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

export function LiveSettlements(_: { title?: string }) {
  const { wide } = useShell();
  const q = useCommandSettlements();
  const me = useMe();
  const unread = useUnreadCount();
  const live = useSettlementActions();
  const person: FinMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const books = useMemo(() => (q.data ? settlementsBooks(q.data) : null), [q.data]);
  if (books) {
    const c: SettlementsData = { platformFinance: { me: person, payments: books } };
    return wide ? <SettlementsDesk c={c} live={live} /> : <SettlementsPhone c={c} live={live} />;
  }
  const frame = { platformFinance: { me: person } };
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load the settlement batches." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading the settlement batches" />
  );
  return wide ? (
    <FinDesk c={frame} sub="Settlements" search={SETTLEMENTS_SEARCH} promo={SETTLEMENTS_PROMO}>
      {body}
    </FinDesk>
  ) : (
    <FinPhone c={frame} title="Settlements" subtitle="Match provider batches, fees, refunds and bank deposits.">
      {body}
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
