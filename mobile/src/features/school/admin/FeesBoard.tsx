import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import type { IconName } from '@/lib/icons';
import { Maple, TypeScale } from '@/constants/maple';
import { Btn, Card, CardHead, IconTile, UnderTabs } from '@/features/portal/PortalParts';
import { BLUE, BODY, LINE, NAVY, RED, TONES, type Tone, WHITE } from '@/features/portal/tokens';

import { type AdminMe, AdminDesk, AdminPhone, BigButton, Cell, type Column, DataTable, Legend, ListCard, ListRow, MenuRow, MiniBtn, money, PageHead, type Stat, StatCard, StatGrid, StatusCell, useSelection } from '../kit/AdminKit';
import { BarChart, Donut, DonutLabel } from '../kit/Charts';

/**
 * The designed Fees & Finance page, drawn from plain figures. Design builds fill it from the
 * sample school; real builds fill it from the finance API (features/school/live/LiveFees.tsx).
 */

export interface FeesStat extends Stat {
  /** The value on a phone tile: "UGX 185.6M". */
  short: string;
  /** The label on a phone tile: "Collected". */
  phoneLabel: string;
}

/** A quick action: it runs something, or switches the page to one of its tabs. */
export interface FeesAction {
  label: string;
  icon: IconName;
  tone: Tone;
  onPress?: () => void;
  tab?: string;
  busy?: boolean;
}

export interface StructureRow {
  key: string;
  n: number;
  item: string;
  grade: string;
  amount: number;
  freq: string;
  to: string;
}

export interface ScheduleRow {
  key: string;
  n: number;
  title: string;
  due: string;
  pct: string;
  tone: Tone;
  onPress?: () => void;
}

export interface PaymentLine {
  key: string;
  n: number;
  date: string;
  name: string;
  grade: string | null;
  amount: number;
  method: string;
  ref: string;
  when: string;
}

export interface ArrearsLine {
  key: string;
  n: number;
  name: string;
  grade: string | null;
  amount: number;
  days: number;
  level: string;
}

export interface FeesBoard {
  me: AdminMe;
  subtitle: string;
  stats: readonly FeesStat[];
  tabs: readonly string[];
  /** Header controls (the sample's year, term and campus pickers). */
  headRight?: ReactNode;
  trend: { labels: readonly string[]; series: readonly { name: string; color: string; values: readonly number[] }[]; max: number; format: (n: number) => string; right?: ReactNode };
  status: { full: number; partial: number; arrears: number; labels: readonly [string, string, string]; right?: ReactNode };
  quick: readonly FeesAction[];
  structures: { rows: readonly StructureRow[]; right?: ReactNode; addFee: () => void; empty: string; onMenu?: (row: StructureRow) => void };
  schedule: { title: string; rows: readonly ScheduleRow[]; right?: ReactNode; empty: string };
  /** What the learner column is called: the sample says "Grade", the API knows the class. */
  gradeLabel: string;
  payments: { rows: readonly PaymentLine[]; empty: string };
  arrears: { rows: readonly ArrearsLine[]; reminded: ReadonlySet<string>; remind: FeesAction; empty: string };
  /** Content for the tabs that aren't one of the tables (Scholarships, Reports). */
  otherTab: (tab: string) => ReactNode;
  phone: {
    right?: ReactNode;
    main: { label: string; onPress: () => void };
    menu: readonly { title: string; body: string; icon: IconName; tone: Tone; onPress: () => void }[];
    onAllPayments: () => void;
  };
}

const LEVEL_TONE: Readonly<Record<string, Tone>> = { High: 'red', Medium: 'orange', Low: 'green' };
const TABLE_TABS: ReadonlySet<string> = new Set(['Overview', 'Fee Structures', 'Payments', 'Arrears']);
const STATUS_COLORS = [Maple.successText, Maple.warning, Maple.error] as const;
/** The overview shows the latest few rows; the tab shows them all. */
const OVERVIEW_ROWS = 5;
const PHONE_ROWS = 3;

const pctOf = (part: number, whole: number): number => (whole === 0 ? 0 : Math.round((part / whole) * 100));

function Empty({ text }: { text: string }) {
  return <Text style={styles.empty}>{text}</Text>;
}

/** School Finance Command & Fee Structures on the desktop reference. */
export function FeesBoardDesk({ board: b }: { board: FeesBoard }) {
  const [tab, setTab] = useState(b.tabs[0]);
  const [selFees, toggleFee] = useSelection();
  const [selPay, togglePay] = useSelection();
  const hasGrade = (rows: readonly { grade: string | null }[]) => rows.some((x) => x.grade !== null);
  const structCols: readonly Column<StructureRow>[] = [
    { label: '#', width: 26, render: (x) => <Cell>{x.n}</Cell> },
    { label: 'Fee Item', flex: 1.3, render: (x) => <Cell strong>{x.item}</Cell> },
    { label: 'Grade / Stream', flex: 1.1, render: (x) => <Cell>{x.grade}</Cell> },
    { label: 'Amount (UGX)', flex: 1, align: 'right', render: (x) => <Cell strong>{money(x.amount)}</Cell> },
    { label: 'Frequency', flex: 0.9, render: (x) => <Cell>{x.freq}</Cell> },
    { label: 'Applicable To', flex: 1.3, render: (x) => <Cell>{x.to}</Cell> },
    { label: 'Status', flex: 0.8, render: () => <StatusCell label="Active" tone="green" icon="check" /> },
  ];
  const payCols: readonly Column<PaymentLine>[] = [
    { label: '#', width: 24, render: (x) => <Cell>{x.n}</Cell> },
    { label: 'Date', flex: 1, render: (x) => <Cell>{x.date}</Cell> },
    { label: 'Student Name', flex: 1.3, render: (x) => <Cell strong>{x.name}</Cell> },
    ...(hasGrade(b.payments.rows) ? [{ label: b.gradeLabel, flex: 0.6, render: (x: PaymentLine) => <Cell>{x.grade ?? '–'}</Cell> }] : []),
    { label: 'Amount (UGX)', flex: 1, align: 'right', render: (x) => <Cell strong>{money(x.amount)}</Cell> },
    { label: 'Method', flex: 1.1, render: (x) => <Cell>{x.method}</Cell> },
    { label: 'Reference', flex: 1.1, render: (x) => <Cell>{x.ref}</Cell> },
    { label: 'Status', flex: 1, render: () => <StatusCell label="Completed" tone="green" /> },
  ];
  const arrCols: readonly Column<ArrearsLine>[] = [
    { label: '#', width: 24, render: (x) => <Cell>{x.n}</Cell> },
    { label: 'Student Name', flex: 1.3, render: (x) => <Cell strong>{x.name}</Cell> },
    ...(hasGrade(b.arrears.rows) ? [{ label: b.gradeLabel, flex: 0.6, render: (x: ArrearsLine) => <Cell>{x.grade ?? '–'}</Cell> }] : []),
    { label: 'Outstanding (UGX)', flex: 1.2, align: 'right', render: (x) => <Cell strong color={RED}>{money(x.amount)}</Cell> },
    { label: 'Days Overdue', flex: 0.9, align: 'center', render: (x) => <Cell color={RED}>{x.days}</Cell> },
    { label: 'Status', flex: 1, render: (x) => (b.arrears.reminded.has(x.key) ? <StatusCell label="Reminded" tone="blue" icon="check" /> : <StatusCell label={x.level} tone={LEVEL_TONE[x.level] ?? 'blue'} />) },
  ];
  const statusTotal = b.status.full + b.status.partial + b.status.arrears;
  const statusRows = [b.status.full, b.status.partial, b.status.arrears].map((v, i) => ({ c: STATUS_COLORS[i], l: b.status.labels[i], v }));
  const run = (q: FeesAction) => (q.tab ? setTab(q.tab) : q.onPress?.());
  const remind = b.arrears.remind;
  return (
    <AdminDesk me={b.me} search="Search students, payments, or reports..." active="Fees & Finance">
      <PageHead title="Fees & Finance" subtitle={b.subtitle} right={b.headRight} />
      <View style={styles.statRow}>
        {b.stats.map((s) => (
          <StatCard key={s.label} s={s} style={styles.flex} />
        ))}
      </View>
      <Card style={styles.tabCard}>
        <UnderTabs items={b.tabs} active={tab} onChange={setTab} size={15} style={styles.tabs} />
      </Card>
      {TABLE_TABS.has(tab) ? null : b.otherTab(tab)}
      {tab === 'Overview' ? (
        <View style={styles.row}>
          <Card style={[styles.block, styles.colTrend]}>
            <CardHead title="Collection Trend" right={b.trend.right} />
            <View style={styles.legendRow}>
              {b.trend.series.map((s) => (
                <Legend key={s.name} color={s.color} label={s.name} />
              ))}
            </View>
            <BarChart labels={b.trend.labels} series={b.trend.series} mode="stacked" max={b.trend.max} height={190} format={b.trend.format} />
          </Card>
          <Card style={[styles.block, styles.colStatus]}>
            <CardHead title="Payment Status" right={b.status.right} />
            <View style={styles.statusRow}>
              <Donut slices={statusRows.map((x) => ({ value: x.v, color: x.c }))} size={160} stroke={22}>
                <DonutLabel value={money(statusTotal)} caption="Students" />
              </Donut>
              <View style={styles.flex}>
                {statusRows.map((x) => (
                  <View key={x.l} style={styles.statusItem}>
                    <Legend color={x.c} label={x.l} />
                    <Text style={styles.statusPct}>{`${pctOf(x.v, statusTotal)}% (${x.v})`}</Text>
                  </View>
                ))}
              </View>
            </View>
          </Card>
          <Card style={[styles.block, styles.colQuick]}>
            <CardHead title="Quick Actions" />
            <View style={styles.quickGrid}>
              {b.quick.map((q) => (
                <Pressable key={q.label} style={[styles.quick, q.busy && styles.busy]} onPress={() => run(q)} disabled={q.busy} accessibilityRole="button" accessibilityLabel={q.label} accessibilityState={{ busy: q.busy }}>
                  <IconTile icon={q.icon} tone={q.tone} solid size={34} radius={9} />
                  <Text style={styles.quickText}>{q.busy ? 'Working…' : q.label}</Text>
                </Pressable>
              ))}
            </View>
          </Card>
        </View>
      ) : null}
      {tab === 'Overview' || tab === 'Fee Structures' ? (
        <View style={styles.row}>
          <Card style={[styles.block, styles.colStruct]}>
            <CardHead
              title="Fee Structures"
              subtitle="Configure tuition, boarding, exam and other fee items by grade."
              right={
                <View style={styles.tools}>
                  {b.structures.right}
                  <Btn label="Add Fee Item" icon="plus" onPress={b.structures.addFee} height={42} />
                </View>
              }
            />
            {b.structures.rows.length ? <DataTable columns={structCols} rows={b.structures.rows} rowKey={(x) => x.key} check menu onMenu={b.structures.onMenu} dense selected={selFees} onToggle={toggleFee} /> : <Empty text={b.structures.empty} />}
          </Card>
          <Card style={[styles.block, styles.colInst]}>
            <CardHead title={b.schedule.title} right={b.schedule.right} />
            {b.schedule.rows.length === 0 ? <Empty text={b.schedule.empty} /> : null}
            {b.schedule.rows.map((x) => (
              <View key={x.key} style={styles.inst}>
                <View style={[styles.instNum, { backgroundColor: TONES[x.tone].solid }]}>
                  <Text style={styles.instNumText}>{x.n}</Text>
                </View>
                <View style={styles.flex}>
                  <Text style={styles.strong}>{x.title}</Text>
                  <Text style={styles.meta}>{x.due}</Text>
                </View>
                <Text style={styles.instPct}>{x.pct}</Text>
                {x.onPress ? (
                  <Pressable style={styles.instMenu} onPress={x.onPress} accessibilityRole="button" accessibilityLabel={`Edit ${x.title}`}>
                    <Icon name="more" size={18} color={BLUE} />
                  </Pressable>
                ) : null}
              </View>
            ))}
          </Card>
        </View>
      ) : null}
      {tab === 'Overview' || tab === 'Payments' || tab === 'Arrears' ? (
        <View style={styles.row}>
          {tab !== 'Arrears' ? (
            <Card style={[styles.block, tab === 'Overview' ? styles.colPay : styles.flex]}>
              <CardHead title="Recent Payments" link={tab === 'Overview' ? 'View All' : undefined} onLink={() => setTab('Payments')} />
              {b.payments.rows.length ? (
                <DataTable columns={payCols} rows={tab === 'Overview' ? b.payments.rows.slice(0, OVERVIEW_ROWS) : b.payments.rows} rowKey={(x) => x.key} check dense selected={selPay} onToggle={togglePay} />
              ) : (
                <Empty text={b.payments.empty} />
              )}
            </Card>
          ) : null}
          {tab !== 'Payments' ? (
            <Card style={[styles.block, styles.flex]}>
              <CardHead title="Arrears & Reminders" right={b.arrears.rows.length ? <MiniBtn label={remind.busy ? 'Sending…' : remind.label} icon={remind.icon} onPress={() => (remind.busy ? undefined : remind.onPress?.())} /> : undefined} />
              {b.arrears.rows.length ? <DataTable columns={arrCols} rows={tab === 'Overview' ? b.arrears.rows.slice(0, OVERVIEW_ROWS) : b.arrears.rows} rowKey={(x) => x.key} dense /> : <Empty text={b.arrears.empty} />}
            </Card>
          ) : null}
        </View>
      ) : null}
    </AdminDesk>
  );
}

/** The phone reference: the four totals, the main sections and recent payments. */
export function FeesBoardPhone({ board: b }: { board: FeesBoard }) {
  const stats: readonly Stat[] = b.stats.map((s) => ({ value: s.short, label: s.phoneLabel, sub: s.sub, subTone: s.subTone, icon: s.icon, tone: s.tone }));
  const recent = b.payments.rows.slice(0, PHONE_ROWS);
  return (
    <AdminPhone me={b.me}>
      <PageHead title="Fees & Finance" subtitle="Manage fee structures, payments and arrears." phone />
      {b.phone.right}
      <StatGrid stats={stats} />
      <BigButton label={b.phone.main.label} onPress={b.phone.main.onPress} />
      {b.phone.menu.map((m) => (
        <MenuRow key={m.title} icon={m.icon} tone={m.tone} title={m.title} body={m.body} onPress={m.onPress} />
      ))}
      <ListCard title="Recent Payments" onAll={b.phone.onAllPayments}>
        {recent.length === 0 ? <Empty text={b.payments.empty} /> : null}
        {recent.map((p, i) => (
          <ListRow
            key={p.key}
            last={i === recent.length - 1}
            lead={<IconTile icon="check" tone="green" solid size={30} radius={15} />}
            title={p.name}
            body={p.grade ?? p.method}
            right={
              <View style={styles.payRight}>
                <Text style={styles.payAmount}>{`UGX ${money(p.amount)}`}</Text>
                <Text style={styles.meta}>{p.when}</Text>
              </View>
            }
          />
        ))}
      </ListCard>
    </AdminPhone>
  );
}

/** The board's bold line, shared with the sample's extra tabs so both read the same. */
export const boardText = StyleSheet.create({
  strong: { fontSize: 14.5, fontWeight: '700', color: NAVY },
});

const styles = StyleSheet.create({
  // Recent payments has nine columns to the arrears table's six.
  colPay: { flex: 1.75, minWidth: 0 },
  flex: { flex: 1, minWidth: 0 },
  strong: boardText.strong,
  meta: { marginTop: 2, fontSize: 12.5, color: BODY },
  empty: { ...TypeScale.bodySecondary, paddingVertical: 14, color: BODY },
  statRow: { flexDirection: 'row', gap: 14 },
  tabCard: { marginTop: 16, paddingVertical: 0, paddingHorizontal: 14 },
  tabs: { borderBottomWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, marginTop: 16 },
  block: { gap: 12, padding: 16 },
  colTrend: { flex: 1.15 },
  colStatus: { flex: 1.05 },
  colQuick: { flex: 1.1 },
  colStruct: { flex: 1.9 },
  colInst: { flex: 1 },
  legendRow: { flexDirection: 'row', gap: 18, justifyContent: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 18, paddingVertical: 6 },
  statusItem: { gap: 2, marginBottom: 12 },
  statusPct: { marginLeft: 19, fontSize: 13.5, color: BODY },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  quick: { flexBasis: '46%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  busy: { opacity: 0.6 },
  quickText: { flex: 1, fontSize: 13, fontWeight: '500', color: NAVY },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  inst: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: LINE },
  instNum: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  instNumText: { fontSize: 15, fontWeight: '700', color: WHITE },
  instPct: { fontSize: 16, fontWeight: '700', color: NAVY },
  instMenu: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: LINE },
  payRight: { alignItems: 'flex-end' },
  payAmount: { fontSize: 14.5, fontWeight: '700', color: Maple.successText },
});
