/**
 * Maple Command › Finance › Corporate Payroll in real builds: the design's own page (PayrollDesk on a desk,
 * PayrollPhone on a phone, each in its finance frame) on Maple's payroll from the Go API, with every control going to
 * the API. The signed-in admin is shown in the frame. While the payroll loads, or when it doesn't, the frame stays
 * and says so.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { FinDesk, type FinMe, FinPhone } from '@/features/command/finance/FinKit';
import { PAYROLL_PROMO, PAYROLL_SEARCH, type PayrollData, PayrollDesk, type PayrollLive, PayrollPhone } from '@/features/command/finance/PayrollViews';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useMaplePayroll, usePayrollActions } from './payroll-api';
import { payrollBooks, payrollCsv } from './payroll-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

function useLive(today: string): PayrollLive {
  const act = usePayrollActions();
  return useMemo<PayrollLive>(
    () => ({
      ...act,
      exportRows: (rows) => {
        saveCsv(`maple-payroll-${today}.csv`, payrollCsv(rows)).catch(() => toast('Couldn’t save the export. Please try again.'));
      },
    }),
    [act, today],
  );
}

export function LivePayroll(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMaplePayroll();
  const me = useMe();
  const unread = useUnreadCount();
  const person: FinMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const corporate = useMemo(() => (q.data ? payrollBooks(q.data, API_URL) : null), [q.data]);
  const live = useLive(q.data?.as_of ?? '');
  if (corporate) {
    const c: PayrollData = { platformFinance: { me: person, corporate } };
    return wide ? <PayrollDesk c={c} live={live} /> : <PayrollPhone c={c} live={live} />;
  }
  const frame = { platformFinance: { me: person } };
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load Maple’s payroll." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading Maple’s payroll" />
  );
  return wide ? (
    <FinDesk c={frame} sub="Payroll" search={PAYROLL_SEARCH} promo={PAYROLL_PROMO}>
      {body}
    </FinDesk>
  ) : (
    <FinPhone c={frame} title="Payroll" subtitle="Salaries, deductions, approvals and statutory payments.">
      {body}
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  state: { alignItems: 'center', gap: 12, paddingVertical: 32 },
});
