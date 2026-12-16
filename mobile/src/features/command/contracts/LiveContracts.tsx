/**
 * Maple Command › Finance › Contracts & Commercial Agreements in real builds: the design's own page (ContractsDesk on
 * a desk, ContractsPhone on a phone, each in its finance frame) on Maple's contracts from the Go API, with every
 * control going to the API. The signed-in admin is shown in the frame. While the contracts load, or when they don't,
 * the frame stays and says so.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { CONTRACTS_PROMO, CONTRACTS_SEARCH, type ContractsData, ContractsDesk, type ContractsLive, ContractsPhone } from '@/features/command/finance/ContractsViews';
import { FinDesk, type FinMe, FinPhone } from '@/features/command/finance/FinKit';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useContractActions, useMapleContracts } from './contracts-api';
import { contractsBooks, contractsCsv } from './contracts-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

function useLive(today: string): ContractsLive {
  const act = useContractActions();
  return useMemo<ContractsLive>(
    () => ({
      ...act,
      exportRows: (rows) => {
        saveCsv(`maple-contracts-${today}.csv`, contractsCsv(rows, today)).catch(() => toast('Couldn’t save the export. Please try again.'));
      },
    }),
    [act, today],
  );
}

export function LiveContracts(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleContracts();
  const me = useMe();
  const unread = useUnreadCount();
  const person: FinMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const commercial = useMemo(() => (q.data ? contractsBooks(q.data) : null), [q.data]);
  const live = useLive(commercial?.today ?? '');
  if (commercial) {
    const c: ContractsData = { platformFinance: { me: person, commercial } };
    return wide ? <ContractsDesk c={c} live={live} /> : <ContractsPhone c={c} live={live} />;
  }
  const frame = { platformFinance: { me: person } };
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load Maple’s contracts." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading Maple’s contracts" />
  );
  return wide ? (
    <FinDesk c={frame} sub="Contracts" search={CONTRACTS_SEARCH} promo={CONTRACTS_PROMO}>
      {body}
    </FinDesk>
  ) : (
    <FinPhone c={frame} title="Contracts" subtitle="School pricing, terms, commissions and renewals.">
      {body}
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
