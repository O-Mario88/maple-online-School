/**
 * Maple Command › Finance › Teacher Payables & Liability Register in real builds: the design's own page (PayablesDesk
 * on a desk, PayablesPhone on a phone, each in its finance frame) on the register from the Go API, with every control
 * going to the API. The signed-in admin is shown in the frame, and the other admins are the batch approvers. While the
 * register loads, or when it doesn't, the frame stays and says so.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { FinDesk, type FinMe, FinPhone } from '@/features/command/finance/FinKit';
import { PAYABLES_PROMO, PAYABLES_SEARCH, PayablesDesk, type PayablesData, type PayablesLive, PayablesPhone } from '@/features/command/finance/PayablesViews';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { usePayableActions, useTeacherPayables } from './payables-api';
import { payablesBooks, payablesCsv } from './payables-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

function useLive(today: string): PayablesLive {
  const act = usePayableActions();
  return useMemo<PayablesLive>(
    () => ({
      ...act,
      exportRows: (rows) => {
        saveCsv(`maple-teacher-payables-${today}.csv`, payablesCsv(rows))
          .then(() => toast(`Teacher liability register exported: ${rows.length} teacher${rows.length === 1 ? '' : 's'} (CSV).`))
          .catch(() => toast('Couldn’t save the export. Please try again.'));
      },
    }),
    [act, today],
  );
}

export function LivePayables(_: { title?: string }) {
  const { wide } = useShell();
  const q = useTeacherPayables();
  const me = useMe();
  const unread = useUnreadCount();
  const person: FinMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const books = useMemo(() => (q.data ? payablesBooks(q.data, API_URL) : null), [q.data]);
  const live = useLive(q.data?.as_of ?? '');
  if (books && q.data) {
    const c: PayablesData = { platformFinance: { me: person, commercial: books, corporate: { approvers: q.data.approvers } } };
    return wide ? <PayablesDesk c={c} live={live} /> : <PayablesPhone c={c} live={live} />;
  }
  const frame = { platformFinance: { me: person } };
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load the teacher payables register." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading the teacher payables register" />
  );
  return wide ? (
    <FinDesk c={frame} sub="Teacher Payables" search={PAYABLES_SEARCH} promo={PAYABLES_PROMO}>
      {body}
    </FinDesk>
  ) : (
    <FinPhone c={frame} title="Teacher Payables" subtitle="Earnings, payouts, reserves, disputes and liability.">
      {body}
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
