/**
 * Maple Command › System Operations in real builds: the design's own page (OpsDesk on a desk, OpsPhone on a phone,
 * each in the Command frame) on the readings from the Go API for the window chosen, with every control going to the
 * API or showing what the API holds. While the page loads, or when it doesn't, the frame stays and says so.
 */
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { CmdHead, type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { OpsDesk, type OpsLive, OpsPhone } from '@/features/command/views/OpsViews';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { LOAD_FAILED, useOpsActions, useOpsPage } from './ops-api';
import { opsDesign, playbookLine, WINDOW_NAMES, windowOf } from './ops-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
const SEARCH = 'Search users, classes, jobs, services, or trace IDs...';

export function LiveOps(_: { title?: string }) {
  const { wide } = useShell();
  const [window, setWindow] = useState<string>(WINDOW_NAMES[0]);
  const q = useOpsPage(windowOf(window));
  const me = useMe();
  const unread = useUnreadCount();
  const act = useOpsActions();
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const page = useMemo(() => (q.data ? opsDesign(q.data) : null), [q.data]);
  const { refetch } = q;
  const refresh = useCallback(() => {
    void Promise.resolve(refetch()).then(() => toast('Metrics refreshed.'));
  }, [refetch]);
  const live = useMemo<OpsLive | null>(() => {
    if (!page) return null;
    const { ops, trails } = page;
    return {
      window,
      setWindow,
      refresh,
      playbook: () => toast(playbookLine(ops.playbook)),
      advance: act.advance,
      retry: () => void act.retry(),
      trails,
      rooms: () => toast(`The ${ops.rooms.length} most recent of ${ops.livekit.rooms.toLocaleString('en-US')} live rooms are listed.`),
      room: (r) => toast(`${r.room}: ${r.rtt} ms round trip, ${r.loss}% packet loss, ${r.region}.`),
    };
  }, [page, window, refresh, act]);
  if (page && live) {
    const c = { me: person, ops: page.ops };
    return wide ? <OpsDesk c={c} live={live} /> : <OpsPhone c={c} live={live} />;
  }
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message={LOAD_FAILED} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading System Operations" />
  );
  return wide ? (
    <CommandDesk me={person} search={SEARCH} active="Operations" sub="System Operations">
      <CmdHead icon="building" title="System Operations, LiveKit Health & River Job Queues" subtitle="Monitor platform health, API performance, database, background jobs, and live class quality in real time." />
      {body}
    </CommandDesk>
  ) : (
    <CommandPhone me={person}>{body}</CommandPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
