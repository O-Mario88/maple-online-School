/**
 * Maple Command › Finance › Invoices in real builds: the design's own page (InvoicesDesk on a desk, InvoicesPhone on
 * a phone, each in its Command frame) on Maple's invoices from the Go API, with every control going to the API. The
 * signed-in admin is shown in the frame. While the invoices load, or when they don't, the frame stays and says so.
 */
import { useMemo } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { type InvoiceOutcome, type InvoicesData, InvoicesDesk, type InvoicesLive, InvoicesPhone } from '@/features/command/views/InvoicesViews';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { saveFile } from '@/lib/files/save-file';
import { useUnreadCount } from '@/lib/inbox/queries';

import { type Answer, type ApiInvoice, SEND_FAILED, useInvoiceActions, useMapleInvoices } from './invoices-api';
import { invoiceRow, invoicesBilling, invoicesCsv, toMinor } from './invoices-data';

const SEARCH = 'Search invoices, institutions, students, or reference numbers...';
const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

/** Copies a link: the clipboard on the web, the share sheet on phones. */
async function shareLink(url: string): Promise<void> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
    await navigator.clipboard.writeText(url);
    return;
  }
  await Share.share({ message: url });
}

const outcome = (a: Answer): InvoiceOutcome => (a.data ? { invoice: invoiceRow(a.data as ApiInvoice) } : { error: a.error ?? SEND_FAILED });

function useLive(today: string): InvoicesLive {
  const act = useInvoiceActions();
  return useMemo<InvoicesLive>(
    () => ({
      raise: async (n) => outcome(await act.raise({ kind: n.type, customer: n.customer, item: n.item, qty: n.qty, currency: n.currency as 'UGX' | 'KES' | 'USD', draft: n.draft })),
      issue: async (i) => outcome(await act.issue(i.number)),
      pay: async (i, amount, method) => outcome(await act.pay(i.number, { amount_minor: toMinor(amount, i.currency), method: method as 'Bank Transfer' })),
      credit: async (i, amount, reason) => outcome(await act.credit(i.number, { amount_minor: toMinor(amount, i.currency), reason })),
      remind: async (i) => outcome(await act.remind(i.number)),
      link: async (i) => {
        const a = await act.link(i.number);
        const url = a.data?.url || a.data?.path;
        if (!url) return { error: a.error ?? SEND_FAILED };
        try {
          await shareLink(url);
        } catch {
          return { url, error: 'The link is ready but couldn’t be copied.' };
        }
        return { url };
      },
      pdf: async (i) => {
        const a = await act.pdf(i.number);
        if (!a.data) return a.error ?? SEND_FAILED;
        return saveFile(`${i.number}.pdf`, a.data, 'application/pdf');
      },
      exportRows: async (rows) => {
        try {
          await saveCsv(`maple-invoices-${today}.csv`, invoicesCsv(rows, today));
          return undefined;
        } catch {
          return 'Couldn’t save the export. Please try again.';
        }
      },
    }),
    [act, today],
  );
}

export function LiveInvoices(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleInvoices();
  const me = useMe();
  const unread = useUnreadCount();
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const billing = useMemo(() => (q.data ? invoicesBilling(q.data) : null), [q.data]);
  const live = useLive(billing?.TODAY ?? '');
  if (billing) {
    const c: InvoicesData = { me: person, ranges: billing.ranges, billing };
    return wide ? <InvoicesDesk c={c} live={live} /> : <InvoicesPhone c={c} live={live} />;
  }
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load Maple’s invoices." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading Maple’s invoices" />
  );
  return wide ? (
    <CommandDesk me={person} search={SEARCH} active="Finance" sub="Invoices">
      {body}
    </CommandDesk>
  ) : (
    <CommandPhone me={person}>{body}</CommandPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
