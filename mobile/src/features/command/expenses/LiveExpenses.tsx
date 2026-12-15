/**
 * Maple Command › Finance › Corporate Expenses in real builds: the design's own page (ExpensesDesk on a desk,
 * ExpensesPhone on a phone, each in its finance frame) on Maple's bills from the Go API, with every control going to
 * the API. The signed-in admin is shown in the frame. While the bills load, or when they don't, the frame stays and
 * says so.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { EXPENSES_PROMO, EXPENSES_SEARCH, type ExpensesData, ExpensesDesk, type ExpensesLive, ExpensesPhone } from '@/features/command/finance/ExpensesViews';
import { FinDesk, type FinMe, FinPhone } from '@/features/command/finance/FinKit';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useExpenseActions, useMapleExpenses } from './expenses-api';
import { expensesBooks, expensesCsv } from './expenses-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

function useLive(today: string): ExpensesLive {
  const act = useExpenseActions();
  return useMemo<ExpensesLive>(
    () => ({
      ...act,
      exportRows: (rows) => {
        saveCsv(`maple-expenses-${today}.csv`, expensesCsv(rows)).catch(() => toast('Couldn’t save the export. Please try again.'));
      },
    }),
    [act, today],
  );
}

export function LiveExpenses(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleExpenses();
  const me = useMe();
  const unread = useUnreadCount();
  const person: FinMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const corporate = useMemo(() => (q.data ? expensesBooks(q.data) : null), [q.data]);
  const live = useLive(corporate?.TODAY ?? '');
  if (corporate) {
    const c: ExpensesData = { platformFinance: { me: person, corporate } };
    return wide ? <ExpensesDesk c={c} live={live} /> : <ExpensesPhone c={c} live={live} />;
  }
  const frame = { platformFinance: { me: person } };
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load Maple’s expenses." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading Maple’s expenses" />
  );
  return wide ? (
    <FinDesk c={frame} sub="Expenses" search={EXPENSES_SEARCH} promo={EXPENSES_PROMO}>
      {body}
    </FinDesk>
  ) : (
    <FinPhone c={frame} title="Expenses" subtitle="Maple's operating costs and accounts payable.">
      {body}
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
