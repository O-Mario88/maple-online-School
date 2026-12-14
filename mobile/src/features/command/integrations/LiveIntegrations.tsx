/**
 * Maple Command › Finance › Financial Integrations in real builds: the design's own page (IntegrationsDesk on a desk,
 * IntegrationsPhone on a phone, each in its finance frame) on Maple's connections from the Go API, with every control
 * going to the API: syncing, connecting, pausing, resuming and rotating, the exceptions and the sync schedule. The
 * signed-in admin is shown in the frame. While the page loads, or when it doesn't, the frame stays and says so.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { FinDesk, type FinMe, FinPhone } from '@/features/command/finance/FinKit';
import { INTEGRATIONS_PROMO, INTEGRATIONS_SEARCH, type IntegrationsData, IntegrationsDesk, type IntegrationsLive, IntegrationsPhone } from '@/features/command/finance/IntegrationsViews';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';

import { useIntegrationActions, useMapleIntegrations } from './integrations-api';
import { integrationsOps } from './integrations-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

export function LiveIntegrations(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleIntegrations();
  const act = useIntegrationActions();
  const me = useMe();
  const unread = useUnreadCount();
  const person: FinMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const view = useMemo(() => (q.data ? integrationsOps(q.data) : null), [q.data]);
  const live = useMemo<IntegrationsLive | null>(() => view && { ...act, today: view.today, dayPrefix: view.dayPrefix, audit: view.audit }, [act, view]);
  if (view && live) {
    const c: IntegrationsData = { platformFinance: { me: person, ops: view.ops } };
    return wide ? <IntegrationsDesk c={c} live={live} /> : <IntegrationsPhone c={c} live={live} />;
  }
  const frame = { platformFinance: { me: person } };
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load the integrations." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading the integrations" />
  );
  return wide ? (
    <FinDesk c={frame} sub="Integrations" search={INTEGRATIONS_SEARCH} promo={INTEGRATIONS_PROMO}>
      {body}
    </FinDesk>
  ) : (
    <FinPhone c={frame} title="Integrations" subtitle="Banks, gateways, exports and webhooks.">
      {body}
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
