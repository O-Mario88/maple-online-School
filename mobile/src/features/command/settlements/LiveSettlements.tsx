/**
 * Maple Command › Finance › Settlements: the approved mockup's page (SettlementsPage) in the finance frame, on
 * Maple's settlement batches from the Go API, a month at a time (this month first, or the ?month= a link names), with every control going to the
 * API. The signed-in admin is shown in the frame. While the batches load, or when they don't, the frame stays and
 * says so.
 */
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { FinDesk, type FinMe, type Promo } from '@/features/command/finance/FinKit';
import { CommandPhone } from '@/features/command/kit/CommandFrame';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';

import { monthOf, useCommandSettlements, useSettlementActions } from './settlements-api';
import { SettlementsPage } from './SettlementsPage';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Platform admin' };
const SEARCH = 'Search Maple';
const PROMO: Promo = { icon: 'building', color: Maple.blue, title: 'Settlements', body: 'Reconcile provider payments with bank deposits.' };

export function LiveSettlements(_: { title?: string }) {
  const { wide } = useShell();
  const asked = useLocalSearchParams<{ month?: string }>().month;
  const [month, setMonth] = useState(() => (typeof asked === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : monthOf(new Date())));
  const q = useCommandSettlements(month);
  const me = useMe();
  const unread = useUnreadCount();
  const actions = useSettlementActions();
  const person: FinMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const frame = { platformFinance: { me: person } };
  const body = q.data ? (
    <SettlementsPage data={q.data} month={q.data.month || month} onMonth={setMonth} actions={actions} wide={wide} />
  ) : q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load the settlement batches." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading the settlement batches" />
  );
  return wide ? (
    <FinDesk c={frame} sub="Settlements" search={SEARCH} promo={PROMO}>
      {body}
    </FinDesk>
  ) : (
    <CommandPhone me={person}>{body}</CommandPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
