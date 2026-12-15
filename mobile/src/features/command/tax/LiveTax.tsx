/**
 * Maple Command › Finance › Tax & Compliance in real builds: renders the approved
 * TaxDesk / TaxPhone inside CommandDesk on live Go API + PostgreSQL data.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { TAX_SEARCH, type TaxData, TaxDesk, type TaxLive, TaxPhone } from '@/features/command/views/TaxViews';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useMapleTax, useTaxActions } from './tax-api';
import { taxBooks, taxDocumentCsv, taxReportCsv, taxTxnDocumentCsv } from './tax-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function LiveTax(_: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleTax();
  const act = useTaxActions();
  const me = useMe();
  const unread = useUnreadCount();
  const person: CmdMe = {
    name: me.data?.full_name ?? '',
    role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff',
    notifications: unread.data ?? 0,
  };
  const mapped = useMemo(() => (q.data ? taxBooks(q.data) : null), [q.data]);
  const live = useMemo<TaxLive | undefined>(() => {
    if (!mapped) return undefined;
    return {
      resendEfris: act.resendEfris,
      fileReturn: act.fileReturn,
      syncEfris: act.syncEfris,
      exportReport: () => {
        saveCsv(`maple-tax-compliance-${mapped.billing.TODAY}.csv`, taxReportCsv(mapped.billing)).catch(
          () => toast('Couldn’t save the tax report. Please try again.'),
        );
      },
      downloadDocument: (docName) => {
        saveCsv(`${slug(docName)}.csv`, taxDocumentCsv(docName, mapped.billing)).catch(
          () => toast('Couldn’t download the document. Please try again.'),
        );
      },
      downloadTxnDocument: (txn, docName) => {
        saveCsv(`${slug(docName)}.csv`, taxTxnDocumentCsv(txn, docName)).catch(
          () => toast('Couldn’t download the receipt. Please try again.'),
        );
      },
    };
  }, [mapped, act]);

  if (mapped && live) {
    const c: TaxData = {
      me: person,
      ranges: mapped.ranges,
      billing: mapped.billing,
    };
    return wide ? <TaxDesk c={c} live={live} /> : <TaxPhone c={c} live={live} />;
  }

  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load tax & compliance ledger." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : (
    <Loading label="Loading tax & compliance ledger" />
  );

  return wide ? (
    <CommandDesk me={person} search={TAX_SEARCH} active="Finance" sub="Tax & Compliance">
      {body}
    </CommandDesk>
  ) : (
    <CommandPhone me={person}>{body}</CommandPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
