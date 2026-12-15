/**
 * Maple Command › Finance › Financial Integrations in real builds: renders the approved
 * IntegrationsDesk / IntegrationsPhone inside FinDesk on live Go API + PostgreSQL data.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { FinDesk, type FinMe, FinPhone } from '@/features/command/finance/FinKit';
import {
  INTEGRATIONS_PROMO,
  INTEGRATIONS_SEARCH,
  type IntegrationsData,
  IntegrationsDesk,
  type IntegrationsLive,
  IntegrationsPhone,
} from '@/features/command/finance/IntegrationsViews';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';

import { useIntegrationActions, useMapleIntegrations } from './integrations-api';
import { integrationsFromApi } from './integrations-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

export function LiveIntegrations(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleIntegrations();
  const act = useIntegrationActions();
  const me = useMe();
  const unread = useUnreadCount();
  const person: FinMe = {
    name: me.data?.full_name ?? '',
    role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff',
    notifications: unread.data ?? 0,
  };
  const mapped = useMemo(() => (q.data ? integrationsFromApi(q.data) : null), [q.data]);
  const live = useMemo<IntegrationsLive | undefined>(() => {
    if (!mapped) return undefined;
    return {
      today: mapped.today,
      auditLog: mapped.auditLog,
      syncSchedule: mapped.syncSchedule,
      createIntegration: act.createIntegration,
      syncIntegrations: act.syncIntegrations,
      updateStatus: act.updateStatus,
      rotateCredential: act.rotateCredential,
      actOnException: act.actOnException,
      updateSchedule: act.updateSchedule,
      healthCheck: act.healthCheck,
    };
  }, [mapped, act]);

  if (mapped && live) {
    const c: IntegrationsData = {
      platformFinance: {
        me: person,
        ops: mapped.ops,
      },
    };
    return wide ? <IntegrationsDesk c={c} live={live} /> : <IntegrationsPhone c={c} live={live} />;
  }

  const frame = { platformFinance: { me: person } };
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load financial integrations." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading financial integrations" />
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
