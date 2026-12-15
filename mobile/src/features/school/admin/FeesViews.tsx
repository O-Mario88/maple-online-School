import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple } from '@/constants/maple';
import { Card, CardHead, IconTile } from '@/features/portal/PortalParts';
import { BLUE } from '@/features/portal/tokens';
import { saveCsv } from '@/lib/files/save-csv';
import { toast } from '@/lib/toast';
import type { MockData } from '@/mock';

import { ListRow, SelectBox, useChoice } from '../kit/AdminKit';
import { boardText, type FeesBoard, FeesBoardDesk, FeesBoardPhone } from './FeesBoard';

type Admin = MockData['schoolAdmin'];
type Fees = Admin['fees'];

/** The sample's reminders: it marks the families as reminded and says how they'd be told. */
function useSampleReminders(f: Fees) {
  const [sent, setSent] = useState<ReadonlySet<string>>(new Set());
  const send = () => {
    setSent(new Set(f.arrears.map((a) => String(a.n))));
    toast(`Arrears reminders sent by WhatsApp to ${f.arrears.length} families, with the balance and a Mobile Money pay link.`);
  };
  return { sent, send };
}

const PHONE_LABEL: Readonly<Record<string, string>> = { 'Total Collected': 'Collected', 'Students with Arrears': 'With Arrears', 'Total Students': 'Students' };
const QUICK_TAB: Readonly<Record<string, string>> = { 'Configure Fee Structures': 'Fee Structures', 'Manage Scholarships': 'Scholarships & Bursaries' };
const REPORTS = ['Collections by grade', 'Arrears ageing', 'Daily cash book', 'Mobile Money settlements'] as const;

/** The sample school's fees as the board's figures; the pickers and toasts are the design's. */
function useSampleBoard(a: Admin): FeesBoard {
  const f = a.fees;
  const r = useSampleReminders(f);
  const [year, setYear, years] = useChoice(a.years);
  const [term, setTerm, terms] = useChoice(a.terms);
  const [campus, setCampus, campuses] = useChoice(a.campuses);
  const [trendTerm, setTrendTerm, trendTerms] = useChoice(['Term 1, 2026', 'Term 3, 2025']);
  const [gradeAll, setGradeAll, gradeAlls] = useChoice(['All Grades', 'Primary', 'Secondary']);
  const [level, setLevel, levels] = useChoice(['All Grades', 'Primary 4', 'Secondary 1']);
  const [instTerm, setInstTerm, instTerms] = useChoice(['Term 1, 2026', 'Term 2, 2026']);
  const [phoneTerm, setPhoneTerm, phoneTerms] = useChoice(['Term 1, 2026', 'Term 2, 2026', 'Term 3, 2026']);
  return {
    me: a.me,
    subtitle: 'Manage fee structures, collections, arrears and financial reports.',
    stats: f.stats.map((s) => ({ ...s, phoneLabel: PHONE_LABEL[s.label] ?? s.label })),
    tabs: f.tabs,
    headRight: (
      <>
        <SelectBox label="Academic Year" value={year} options={years} onChange={setYear} />
        <SelectBox label="Term" value={term} options={terms} onChange={setTerm} />
        <SelectBox label="Campus" value={campus} options={campuses} onChange={setCampus} />
      </>
    ),
    trend: {
      labels: f.trend.labels,
      series: [
        { name: 'Collected', color: Maple.successText, values: f.trend.collected },
        { name: 'Outstanding', color: Maple.error, values: f.trend.outstanding },
      ],
      max: 100,
      format: (n) => (n ? `UGX ${n}M` : '0'),
      right: <SelectBox value={trendTerm} options={trendTerms} onChange={setTrendTerm} width={140} />,
    },
    status: { ...f.status, labels: ['Paid in Full', 'Partially Paid', 'In Arrears'], right: <SelectBox value={gradeAll} options={gradeAlls} onChange={setGradeAll} width={124} /> },
    quick: f.quick.map((q) => ({
      label: q.label,
      icon: q.icon,
      tone: q.label.includes('Reminders') ? 'green' : 'blue',
      tab: QUICK_TAB[q.label],
      onPress: q.label === 'Send Arrears Reminders' ? r.send : () => toast(`${q.label}: the form opens here.`),
    })),
    structures: {
      rows: f.structures.map((x) => ({ key: String(x.n), ...x })),
      right: <SelectBox label="Grade Level" value={level} options={levels} onChange={setLevel} />,
      addFee: () => toast('Name the fee, its amount, which grades pay it and how often.'),
      empty: 'No fee items yet.',
    },
    schedule: {
      title: 'Installment Schedule',
      rows: f.installments.map((x) => ({ key: String(x.n), ...x, onPress: () => toast(`Change the ${x.title.toLowerCase()} date or share.`) })),
      right: <SelectBox value={instTerm} options={instTerms} onChange={setInstTerm} width={136} />,
      empty: 'No installments set.',
    },
    gradeLabel: 'Grade',
    payments: { rows: f.payments.map((x) => ({ key: x.ref, ...x })), empty: 'No payments yet.' },
    arrears: { rows: f.arrears.map((x) => ({ key: String(x.n), ...x })), reminded: r.sent, remind: { label: 'Send Reminders', icon: 'chat', tone: 'green', onPress: r.send }, empty: 'No arrears.' },
    otherTab: (tab) => (
      <Card style={styles.block}>
        <CardHead title={tab} subtitle={tab === 'Scholarships & Bursaries' ? 'Financial support awarded this term.' : 'Collections, arrears and ledgers, ready to export.'} />
        {tab === 'Scholarships & Bursaries'
          ? f.scholarships.map((s, i) => (
              <ListRow key={s.name} last={i === f.scholarships.length - 1} lead={<IconTile icon="cap" tone="green" size={40} radius={10} />} title={s.name} body={`${s.covers}  •  ${s.learners} learners`} right={<Text style={boardText.strong}>{s.budget}</Text>} />
            ))
          : REPORTS.map((x, i) => (
              <ListRow
                key={x}
                last={i === REPORTS.length - 1}
                lead={<IconTile icon="doc" tone="blue" size={40} radius={10} />}
                title={x}
                body="PDF or CSV"
                onPress={() => {
                  const csv = ['Fee,Grades,Amount', ...f.structures.map((r) => `"${r.item}","${r.grade}","${r.amount}"`)].join('\n');
                  void saveCsv(`${x.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`, csv).then(() => toast(`Downloaded ${x} CSV.`));
                }}
                right={<Icon name="download" size={18} color={BLUE} />}
              />
            ))}
      </Card>
    ),
    phone: {
      right: <SelectBox value={phoneTerm} options={phoneTerms} onChange={setPhoneTerm} />,
      main: { label: 'View Collection Details', onPress: () => router.push('/admin/finance/ledger' as never) },
      menu: f.phoneMenu.map((m) => ({
        ...m,
        onPress: () => {
          if (m.title === 'Automated Reminders') return r.send();
          if (m.title === 'Payment Records') return router.push('/admin/finance/ledger' as never);
          toast(`${m.title}: open on a computer for the full editor, or review it here.`);
        },
      })),
      onAllPayments: () => router.push('/admin/finance/ledger' as never),
    },
  };
}

/** School Finance Command & Fee Structures on the desktop reference. */
export function FeesDesk({ a }: { a: Admin }) {
  return <FeesBoardDesk board={useSampleBoard(a)} />;
}

/** The phone reference: term, the four totals, the main sections and recent payments. */
export function FeesPhone({ a }: { a: Admin }) {
  return <FeesBoardPhone board={useSampleBoard(a)} />;
}

const styles = StyleSheet.create({
  block: { gap: 12, padding: 16 },
});
