/**
 * Maple Command › Finance › Platform Financial Reports in real builds: renders the approved
 * ReportsDesk / ReportsPhone inside the finance frame on live Corporate General Ledger data.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { FinDesk, type FinMe, FinPhone } from '@/features/command/finance/FinKit';
import {
  REPORTS_PROMO,
  REPORTS_SEARCH,
  type ReportsData,
  ReportsDesk,
  type ReportsLive,
  ReportsPhone,
} from '@/features/command/finance/ReportsViews';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useMapleReports, useReportActions } from './reports-api';
import { reportsBooks, reportsPackCsv } from './reports-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

export function LiveReports(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleReports();
  const act = useReportActions();
  const me = useMe();
  const unread = useUnreadCount();
  const person: FinMe = {
    name: me.data?.full_name ?? '',
    role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff',
    notifications: unread.data ?? 0,
  };
  const mapped = useMemo(() => (q.data ? reportsBooks(q.data) : null), [q.data]);
  const live = useMemo<ReportsLive | undefined>(() => {
    if (!mapped) return undefined;
    return {
      generated: mapped.generated,
      generate: act.generate,
      exportPack: (period) => {
        saveCsv(`maple-financial-reports-${mapped.ledger.TODAY}.csv`, reportsPackCsv(mapped.ledger, mapped.planning, period)).catch(
          () => toast('Couldn’t save the export. Please try again.'),
        );
      },
    };
  }, [mapped, act]);

  if (mapped && live) {
    const c: ReportsData = {
      platformFinance: {
        me: person,
        ledger: mapped.ledger,
        planning: mapped.planning,
      },
    };
    return wide ? <ReportsDesk c={c} live={live} /> : <ReportsPhone c={c} live={live} />;
  }

  const frame = { platformFinance: { me: person } };
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load platform financial reports." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading platform financial reports" />
  );

  return wide ? (
    <FinDesk c={frame} sub="Reports" search={REPORTS_SEARCH} promo={REPORTS_PROMO}>
      {body}
    </FinDesk>
  ) : (
    <FinPhone c={frame} title="Financial Reports" subtitle="Auditable statements built from the ledger.">
      {body}
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
