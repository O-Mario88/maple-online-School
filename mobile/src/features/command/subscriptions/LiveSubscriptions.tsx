/**
 * Maple Command › Finance › Subscription Management in real builds: the design's own page (SubscriptionsDesk on a
 * desk, SubscriptionsPhone on a phone, each in its finance frame) on Maple's subscriptions from the Go API, with every
 * control going to the API. The signed-in admin is shown in the frame. While the subscriptions load, or when they
 * don't, the frame stays and says so.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { FinDesk, type FinMe, FinPhone } from '@/features/command/finance/FinKit';
import { SUBSCRIPTIONS_PROMO, SUBSCRIPTIONS_SEARCH, type SubsData, SubscriptionsDesk, type SubscriptionsLive, SubscriptionsPhone } from '@/features/command/finance/SubscriptionsViews';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useCommandSubscriptions, useSubscriptionActions } from './subscriptions-api';
import { subscriptionsBooks, subscriptionsCsv } from './subscriptions-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

function useLive(today: string, plans: SubsData['platformFinance']['subscriptions']['plans']): SubscriptionsLive {
  const act = useSubscriptionActions();
  return useMemo<SubscriptionsLive>(
    () => ({
      ...act,
      exportRows: (rows) => {
        saveCsv(`maple-subscriptions-${today}.csv`, subscriptionsCsv(rows, plans))
          .then(() => toast(`Subscriptions exported: ${rows.length} subscription${rows.length === 1 ? '' : 's'} (CSV).`))
          .catch(() => toast('Couldn’t save the export. Please try again.'));
      },
    }),
    [act, today, plans],
  );
}

export function LiveSubscriptions(_: { title?: string }) {
  const { wide } = useShell();
  const q = useCommandSubscriptions();
  const me = useMe();
  const unread = useUnreadCount();
  const person: FinMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const books = useMemo(() => (q.data ? subscriptionsBooks(q.data, API_URL) : null), [q.data]);
  const live = useLive(books?.TODAY ?? '', books?.plans ?? []);
  if (books) {
    const c: SubsData = { platformFinance: { me: person, subscriptions: books } };
    return wide ? <SubscriptionsDesk c={c} live={live} /> : <SubscriptionsPhone c={c} live={live} />;
  }
  const frame = { platformFinance: { me: person } };
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load Maple’s subscriptions." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading Maple’s subscriptions" />
  );
  return wide ? (
    <FinDesk c={frame} sub="Subscriptions" search={SUBSCRIPTIONS_SEARCH} promo={SUBSCRIPTIONS_PROMO}>
      {body}
    </FinDesk>
  ) : (
    <FinPhone c={frame} title="Subscriptions" subtitle="Plans, renewals, upgrades, failed payments and recurring revenue.">
      {body}
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
