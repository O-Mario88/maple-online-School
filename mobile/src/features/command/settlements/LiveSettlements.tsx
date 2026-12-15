/**
 * Maple Command › Finance › Settlement Reconciliation in real builds: renders the approved
 * SettlementsDesk / SettlementsPhone inside FinDesk on live Go API + PostgreSQL data.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { FinDesk, type FinMe, FinPhone } from '@/features/command/finance/FinKit';
import {
  SETTLEMENTS_PROMO,
  SETTLEMENTS_SEARCH,
  type SettlementsData,
  SettlementsDesk,
  type SettlementsLive,
  SettlementsPhone,
} from '@/features/command/finance/SettlementsViews';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';

import { useMapleSettlements, useSettlementActions } from './settlements-api';
import { settlementsFromApi } from './settlements-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

export function LiveSettlements(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleSettlements();
  const act = useSettlementActions();
  const me = useMe();
  const unread = useUnreadCount();
  const person: FinMe = {
    name: me.data?.full_name ?? '',
    role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff',
    notifications: unread.data ?? 0,
  };
  const mapped = useMemo(() => (q.data ? settlementsFromApi(q.data) : null), [q.data]);
  const live = useMemo<SettlementsLive | undefined>(() => {
    if (!mapped) return undefined;
    return {
      synced: mapped.synced,
      activityLog: mapped.activityLog,
      ranges: mapped.ranges,
      matchDeposit: act.matchDeposit,
      resolveDifference: act.resolveDifference,
      escalateBatch: act.escalateBatch,
      syncProviders: act.syncProviders,
    };
  }, [mapped, act]);

  if (mapped && live) {
    const c: SettlementsData = {
      platformFinance: {
        me: person,
        payments: mapped.payments,
      },
    };
    return wide ? <SettlementsDesk c={c} live={live} /> : <SettlementsPhone c={c} live={live} />;
  }

  const frame = { platformFinance: { me: person } };
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load settlement reconciliation." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading settlement reconciliation" />
  );

  return wide ? (
    <FinDesk c={frame} sub="Settlements" search={SETTLEMENTS_SEARCH} promo={SETTLEMENTS_PROMO}>
      {body}
    </FinDesk>
  ) : (
    <FinPhone c={frame} title="Settlement Reconciliation" subtitle="Match provider payments, fees, refunds and bank deposits.">
      {body}
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
