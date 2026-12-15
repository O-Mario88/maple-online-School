/**
 * Maple Command › Executive Overview in real builds: renders the approved OverviewDesk /
 * OverviewPhone inside CommandDesk on live Go API + PostgreSQL data.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { OVERVIEW_SEARCH, type OverviewData, OverviewDesk, type OverviewLive, OverviewPhone } from '@/features/command/views/OverviewViews';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';

import { useMapleOverview } from './overview-api';
import { overviewBooks } from './overview-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

export function LiveOverview(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleOverview();
  const me = useMe();
  const unread = useUnreadCount();
  const person: CmdMe = {
    name: me.data?.full_name ?? '',
    role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff',
    notifications: unread.data ?? 0,
  };
  const mapped = useMemo(() => (q.data ? overviewBooks(q.data, API_URL) : null), [q.data]);
  const live = useMemo<OverviewLive>(
    () => ({
      refresh: async () => {
        await q.refetch();
      },
    }),
    [q],
  );

  if (mapped) {
    const c: OverviewData = {
      me: person,
      ranges: mapped.ranges,
      overview: mapped.overview,
    };
    return wide ? <OverviewDesk c={c} live={live} /> : <OverviewPhone c={c} live={live} />;
  }

  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load executive overview." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading executive overview" />
  );

  return wide ? (
    <CommandDesk me={person} search={OVERVIEW_SEARCH} active="Overview">
      {body}
    </CommandDesk>
  ) : (
    <CommandPhone me={person}>{body}</CommandPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
