/**
 * Maple Command › Communications › Broadcasts in real builds: renders the approved
 * BroadcastsDesk / BroadcastsPhone inside CommandDesk on live Go API + PostgreSQL data.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { COMMS_SEARCH } from '@/features/command/views/CommsAnnouncements';
import {
  type BroadcastsData,
  BroadcastsDesk,
  type BroadcastsLive,
  BroadcastsPhone,
} from '@/features/command/views/CommsBroadcasts';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';

import { useBroadcastActions, useMapleBroadcasts } from './publish-api';
import { broadcastsBooks } from './publish-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

export function LiveBroadcasts(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleBroadcasts();
  const act = useBroadcastActions();
  const me = useMe();
  const unread = useUnreadCount();
  const person: CmdMe = {
    name: me.data?.full_name ?? '',
    role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff',
    notifications: unread.data ?? 0,
  };
  const mapped = useMemo(() => (q.data ? broadcastsBooks(q.data, API_URL) : null), [q.data]);
  const live = useMemo<BroadcastsLive>(() => ({ sendBroadcast: act.send }), [act]);

  if (mapped) {
    const c: BroadcastsData = {
      me: person,
      ranges: mapped.ranges,
      comms: mapped.comms,
    };
    return wide ? <BroadcastsDesk c={c} live={live} /> : <BroadcastsPhone c={c} live={live} />;
  }

  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load broadcasts." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading broadcasts" />
  );

  return wide ? (
    <CommandDesk me={person} search={COMMS_SEARCH} active="Communications" sub="Broadcasts">
      {body}
    </CommandDesk>
  ) : (
    <CommandPhone me={person}>{body}</CommandPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
