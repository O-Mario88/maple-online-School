/**
 * Maple Command › Finance › Unit Economics & Profitability in real builds: renders the approved
 * ProfitabilityDesk / ProfitabilityPhone inside the finance frame on live Go API + General Ledger data.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { FinDesk, type FinMe, FinPhone } from '@/features/command/finance/FinKit';
import {
  PROFITABILITY_PROMO,
  PROFITABILITY_SEARCH,
  type ProfitabilityData,
  ProfitabilityDesk,
  type ProfitabilityLive,
  ProfitabilityPhone,
} from '@/features/command/finance/ProfitabilityViews';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useMapleProfitability } from './profitability-api';
import { profitabilityBooks, profitabilityPackCsv } from './profitability-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

export function LiveProfitability(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleProfitability();
  const me = useMe();
  const unread = useUnreadCount();
  const person: FinMe = {
    name: me.data?.full_name ?? '',
    role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff',
    notifications: unread.data ?? 0,
  };
  const mapped = useMemo(() => (q.data ? profitabilityBooks(q.data) : null), [q.data]);
  const live = useMemo<ProfitabilityLive | undefined>(() => {
    if (!mapped) return undefined;
    return {
      periods: mapped.periods,
      exportPack: (period) => {
        saveCsv(`maple-profitability-${mapped.ledger.TODAY}.csv`, profitabilityPackCsv(mapped.ledger, mapped.ops, period)).catch(
          () => toast('Couldn’t save the export. Please try again.'),
        );
      },
    };
  }, [mapped]);

  if (mapped && live) {
    const c: ProfitabilityData = {
      platformFinance: {
        me: person,
        ledger: mapped.ledger,
        ops: mapped.ops,
      },
    };
    return wide ? <ProfitabilityDesk c={c} live={live} /> : <ProfitabilityPhone c={c} live={live} />;
  }

  const frame = { platformFinance: { me: person } };
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load unit economics & profitability." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading unit economics & profitability" />
  );

  return wide ? (
    <FinDesk c={frame} sub="Profitability" search={PROFITABILITY_SEARCH} promo={PROFITABILITY_PROMO}>
      {body}
    </FinDesk>
  ) : (
    <FinPhone c={frame} title="Profitability" subtitle="Unit economics by region, curriculum and plan.">
      {body}
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
