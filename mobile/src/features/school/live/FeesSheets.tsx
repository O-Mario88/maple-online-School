import { StyleSheet, Text } from 'react-native';

import { Icon } from '@/components/icon';
import { Body, Button, Row } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { TypeScale } from '@/constants/maple';
import { IconTile } from '@/features/portal/PortalParts';
import { BLUE, NAVY } from '@/features/portal/tokens';
import { ListRow } from '@/features/school/kit/AdminKit';
import { formatMoney, type SchoolChoice } from '@/lib/finance/fees';
import { arrearsAgeingCsv, cashBookCsv, collectionsByGradeCsv, type FeeNames, type FeesOverview, mobileMoneyCsv } from '@/lib/finance/fees-overview';
import { saveCsv } from '@/lib/files/save-csv';
import { toast } from '@/lib/toast';

/** The Fees page's reports and the phone's sheets for its sections. */

const fileName = (school: string, report: string) =>
  `${`${school}-${report}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')}.csv`;

/** The four reports the design lists, each a CSV built from the school's own records. */
export function ReportList({ overview: o, names, school }: { overview: FeesOverview; names: FeeNames; school: SchoolChoice }) {
  const save = (title: string, csv: string) => saveCsv(fileName(school.name, title), csv).catch((e: Error) => toast(e.message));
  const reports = [
    { title: 'Collections by grade', csv: () => collectionsByGradeCsv(o.invoices, names), has: o.invoices.length > 0 },
    { title: 'Arrears ageing', csv: () => arrearsAgeingCsv(o.arrears), has: true },
    { title: 'Daily cash book', csv: () => cashBookCsv(o.payments), has: o.payments.length > 0 },
    { title: 'Mobile Money settlements', csv: () => mobileMoneyCsv(o.payments), has: o.payments.some((p) => p.method.includes('Money')) },
  ];
  return (
    <>
      {reports.map((r, i) => (
        <ListRow
          key={r.title}
          last={i === reports.length - 1}
          lead={<IconTile icon="doc" tone="blue" size={40} radius={10} />}
          title={r.title}
          body={r.has ? 'CSV for a spreadsheet' : 'Nothing to report yet'}
          onPress={r.has ? () => save(r.title, r.csv()) : undefined}
          right={r.has ? <Icon name="download" size={18} color={BLUE} /> : undefined}
        />
      ))}
    </>
  );
}

export function ReportsSheet({ visible, onClose, ...list }: { visible: boolean; onClose: () => void; overview: FeesOverview; names: FeeNames; school: SchoolChoice }) {
  return (
    <Sheet visible={visible} title="Reports" onClose={onClose}>
      <ReportList {...list} />
    </Sheet>
  );
}

/** What was billed, collected, waived and is still owed, and each month's collections. */
export function CollectionSheet({ overview: o, visible, onClose }: { overview: FeesOverview; visible: boolean; onClose: () => void }) {
  const money = (n: number) => formatMoney(n, o.currency);
  return (
    <Sheet visible={visible} title="Collection details" onClose={onClose}>
      <Row title="Billed" detail={money(o.billed)} />
      <Row title="Collected" detail={`${money(o.collected)} · ${Math.round(o.collectedShare * 100)}%`} />
      <Row title="Waived by bursaries" detail={money(o.waived)} />
      <Row title="Outstanding" detail={money(o.outstanding)} />
      <Text style={styles.head}>By month</Text>
      {o.trend.map((t) => (
        <Row key={t.label} title={t.label} detail={`${money(t.collected)} collected · ${money(t.outstanding)} owed at month end`} />
      ))}
    </Sheet>
  );
}

/** The fee structures on a phone, with adding a fee and billing a class. */
export function StructuresSheet({ overview: o, visible, onClose, onAdd, onInvoice }: { overview: FeesOverview; visible: boolean; onClose: () => void; onAdd: () => void; onInvoice: () => void }) {
  return (
    <Sheet visible={visible} title="Fee structures" onClose={onClose}>
      {o.structures.length === 0 ? <Body muted>No fee items yet. Add tuition, lunch and the rest, then invoice each class.</Body> : null}
      {o.structures.map((s) => (
        <Row key={s.id} title={s.name} detail={`${s.grade} · ${s.term} · ${formatMoney(s.amount, o.currency)}`} />
      ))}
      <Button icon="plus" label="Add Fee Item" onPress={onAdd} />
      <Button variant="secondary" icon="doc" label="Invoice a Class" onPress={onInvoice} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  head: { ...TypeScale.cardTitle, marginTop: 8, color: NAVY },
});
