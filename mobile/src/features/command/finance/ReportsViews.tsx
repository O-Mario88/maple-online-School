import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ComboChart } from '@/features/command/kit/CmdCharts';
import { type Kpi, OutlineBtn, PrimaryBtn, RangeBox } from '@/features/command/kit/CmdParts';
import type { CommandData } from '@/features/command/kit/CommandRoute';
import { statements } from '@/features/command/logic/ledger';
import { balanceSheet, checksum, type GeneratedReport, generateReport, profitAndLoss, type ReportKind } from '@/features/command/logic/reports';
import { BLUE, BODY, LINE, NAVY, RED, TONES } from '@/features/portal/tokens';
import { accountBalance } from '@/features/school/accounting/books';
import type { IconName } from '@/lib/icons';
import { isServed } from '@/lib/served';
import { toast } from '@/lib/toast';

import { type FormAsk, FormModal } from './FinForm';
import { FinDesk, FinHead, type FinMe, FinPanel, FinPhone, FinStats, FinTabs, num, type Promo, RingLegend, SumLine, ugx } from './FinKit';
import type { LedgerBooks } from './LedgerViews';
import { Maple } from '@/constants/maple';

export interface ReportsPlanning {
  periods: readonly string[];
  priorYear: Readonly<Record<string, number>>;
  cashFlowYtd: { operating: number; investing: number; financing: number };
  statementsList: readonly { kind: ReportKind; label: string; note: string; icon: IconName }[];
  managementReports: readonly { label: string; route: string; icon: IconName }[];
  reportTrend: { labels: readonly string[]; revenue: readonly number[]; expenses: readonly number[] };
}

export interface ReportsData {
  platformFinance: {
    me: FinMe;
    ledger: LedgerBooks;
    planning: ReportsPlanning;
  };
}

export interface ReportsLive {
  generated: readonly GeneratedReport[];
  generate: (kind: ReportKind, period: string, format: string) => Promise<{ error?: string; report?: GeneratedReport }>;
  exportPack: (period: string) => void;
}

type C = ReportsData['platformFinance'];
const TABS = ['Overview', 'Profit & Loss (P&L)', 'Balance Sheet', 'Cash Flow', 'Changes in Equity', 'General Ledger', 'Management Reports', 'Audit & Compliance'] as const;
const KINDS: readonly ReportKind[] = ['Profit & Loss', 'Balance Sheet', 'Cash Flow', 'Changes in Equity', 'General Ledger'];
const STREAM_COLORS = [Maple.blue, Maple.successText, Maple.warning, Maple.blue] as const;
export const REPORTS_PROMO: Promo = { icon: 'chart', color: Maple.blue, title: 'Financial Reports', body: "Auditable financial statements, ledgers and management reports for Maple." };
export const REPORTS_SEARCH = 'Search reports, financial statements, period, or account...';

const pct = (now: number, then: number) => (then ? ((now - then) / Math.abs(then)) * 100 : 0);
const signed = (n: number) => `${n < 0 ? '(' : '+'}${num(Math.abs(n))}${n < 0 ? ')' : ''}`;

function useReports(c: C, live?: ReportsLive) {
  const L = c.ledger;
  const P = c.planning;
  const [tab, setTab] = useState<string>(TABS[0]);
  const [period, setPeriod] = useState<string>(P.periods[0]);
  const [ask, setAsk] = useState<FormAsk | null>(null);
  const [localMade, setLocalMade] = useState<readonly GeneratedReport[]>([]);
  const made = live ? live.generated : localMade;
  const pl = profitAndLoss(L.accounts, L.entries);
  const bs = balanceSheet(L.accounts, L.entries);
  const st = statements(L.accounts, L.entries);
  const bal = (code: string) => accountBalance(code, L.entries, L.accounts);
  const prior = (code: string) => P.priorYear[code] ?? 0;
  const lines = (type: 'Income' | 'Expense') => L.accounts.filter((a) => a.type === type).map((a) => ({ code: a.code, name: a.name, now: bal(a.code), then: prior(a.code) }));
  const income = lines('Income');
  const costs = lines('Expense');
  const priorRevenue = income.reduce((s, x) => s + x.then, 0);
  const priorCosts = costs.reduce((s, x) => s + x.then, 0);
  const cf = P.cashFlowYtd;
  const netCash = cf.operating + cf.investing + cf.financing;
  const closingCash = bal('1100');
  const sum = checksum(L.entries);

  const generate = (kind?: ReportKind) =>
    setAsk({
      title: 'Generate report',
      body: `Built from ${L.entries.length} posted journals in the corporate ledger (checksum ${sum}). Regenerating against the same ledger gives the same figures and checksum.`,
      fields: [
        { key: 'kind', label: 'Report', kind: 'choice', options: kind ? [kind, ...KINDS.filter((k) => k !== kind)] : KINDS },
        { key: 'period', label: 'Period', kind: 'choice', options: [period, ...P.periods.filter((x) => x !== period)] },
        { key: 'format', label: 'Format', kind: 'choice', options: ['PDF (signed)', 'Excel (XLSX)'] },
      ],
      confirm: 'Generate',
      onSubmit: async (v) => {
        const chosenKind = v.kind as ReportKind;
        const chosenPeriod = v.period ?? period;
        const chosenFormat = v.format ?? 'PDF (signed)';
        if (live) {
          const out = await live.generate(chosenKind, chosenPeriod, chosenFormat);
          if (out.error || !out.report) return out.error ?? 'Could not generate report.';
          const r = out.report;
          toast(`${r.id} ${r.kind} (${chosenFormat}) generated by ${r.by}. Ledger checksum ${r.checksum}; headline ${ugx(r.headline)}.`);
          return undefined;
        }
        const id = `RPT-2026-${String(41 + localMade.length).padStart(4, '0')}`;
        const r = generateReport(chosenKind, chosenPeriod, L.accounts, L.entries, c.me.name.replace(/^Mr\.\s*/, ''), 'Oct 31, 2026 10:24', id);
        setLocalMade((prev) => [r, ...prev]);
        toast(`${id} ${r.kind} (${chosenFormat}) generated by ${r.by}. Ledger checksum ${r.checksum}; headline ${ugx(r.headline)}.`);
        return undefined;
      },
    });
  const exportAll = () => {
    if (live) {
      live.exportPack(period);
      return;
    }
    toast(`Financial statements pack exported for ${period}: P&L, balance sheet, cash flow, changes in equity and notes.`);
  };

  const stats: readonly Kpi[] = [
    { label: 'Total Revenue (YTD)', value: ugx(st.revenue), delta: `${pct(st.revenue, priorRevenue).toFixed(1)}%`, icon: 'layers', tone: 'blue' },
    { label: 'Total Expenses (YTD)', value: ugx(st.expenses), delta: `${pct(st.expenses, priorCosts).toFixed(1)}%`, icon: 'database', tone: 'orange', valueTone: 'red' },
    { label: 'Operating Profit (YTD)', value: ugx(pl.operatingProfit), icon: 'chart', tone: 'blue' },
    { label: 'Net Profit (YTD)', value: ugx(pl.netProfit), caption: `Margin ${pl.margin}%`, icon: 'check', tone: 'green' },
    { label: 'Operating Cash Flow (YTD)', value: ugx(cf.operating), icon: 'sync', tone: 'green' },
    { label: 'Total Assets', value: ugx(bs.totalAssets), icon: 'building', tone: 'blue' },
  ];
  return { L, P, tab, setTab, period, setPeriod, ask, setAsk, generate, exportAll, made, pl, bs, st, income, costs, priorRevenue, priorCosts, cf, netCash, closingCash, sum, stats };
}
type U = ReturnType<typeof useReports>;

function Trend({ u, phone = false }: { u: U; phone?: boolean }) {
  const f = u.P.reportTrend;
  return (
    <FinPanel icon="chart" title="Revenue & Expense Trend" style={!phone && styles.flex}>
      <ComboChart
        labels={f.labels}
        bars={[
          { name: 'Revenue', color: Maple.blue, values: f.revenue },
          { name: 'Expenses', color: Maple.blueLine, values: f.expenses },
        ]}
        line={{ name: 'Net Profit', color: Maple.successText, values: f.revenue.map((v, i) => v - f.expenses[i]), dots: true }}
        max={1200}
        lineMax={1200}
        rightAxis={false}
        every={phone ? 2 : 1}
        height={phone ? 190 : 156}
        format={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}B` : v ? `${Math.round(v)}M` : '0')}
      />
      <View style={styles.legend}>
        {(
          [
            ['Revenue', Maple.blue],
            ['Expenses', Maple.blueLine],
            ['Net Profit', Maple.successText],
          ] as const
        ).map(([l, col]) => (
          <View key={l} style={styles.inline}>
            <View style={[styles.dot, { backgroundColor: col }]} />
            <Text style={styles.cell}>{l}</Text>
          </View>
        ))}
      </View>
    </FinPanel>
  );
}

function Streams({ u, phone = false }: { u: U; phone?: boolean }) {
  return (
    <FinPanel icon="poll" title="Revenue by Stream (YTD)" style={!phone && styles.flex}>
      <RingLegend phone={phone} size={150} center={`UGX ${(u.st.revenue / 1e9).toFixed(2)}B`} caption="Total Revenue" parts={u.income.map((x, i) => ({ label: x.name, value: x.now, color: STREAM_COLORS[i % STREAM_COLORS.length] }))} />
    </FinPanel>
  );
}

function Statements({ u }: { u: U }) {
  return (
    <FinPanel icon="doc" title="Financial Statements">
      {u.P.statementsList.map((s) => (
        <Pressable key={s.kind} style={styles.link} onPress={() => u.generate(s.kind)} accessibilityRole="button" accessibilityLabel={`Generate ${s.label}`}>
          <Icon name={s.icon} size={20} color={TONES.purple.solid} />
          <View style={styles.flex}>
            <Text style={styles.tdStrong}>{s.label}</Text>
            <Text style={styles.cell}>{s.note}</Text>
          </View>
          <Icon name="chevronRight" size={16} color={BLUE} />
        </Pressable>
      ))}
    </FinPanel>
  );
}

function Management({ u }: { u: U }) {
  return (
    <FinPanel icon="calendar" title="Management Reports">
      {u.P.managementReports.map((m) => (
        <Pressable
          key={m.label}
          style={styles.link}
          onPress={() => {
            if (isServed(m.route as never)) router.push(m.route as never);
            else u.setTab('Management Reports');
          }}
          accessibilityRole="link"
          accessibilityLabel={m.label}>
          <Icon name={m.icon} size={18} color={TONES.green.solid} />
          <Text style={[styles.td, styles.flex]}>{m.label}</Text>
          <Icon name="chevronRight" size={16} color={BLUE} />
        </Pressable>
      ))}
    </FinPanel>
  );
}

function PnL({ u }: { u: U }) {
  const head = (
    <View style={[styles.tRow, styles.tHead]}>
      <Text style={[styles.tName, styles.th]}>Item</Text>
      <Text style={[styles.tNum, styles.th]}>Jan – Oct 2026</Text>
      <Text style={[styles.tNum, styles.th]}>Jan – Oct 2025</Text>
      <Text style={[styles.tNum, styles.th]}>Change</Text>
      <Text style={[styles.tPct, styles.th]}>% Change</Text>
    </View>
  );
  const row = (name: string, now: number, then: number, style?: object, strong = false) => (
    <View key={name} style={[styles.tRow, style]}>
      <Text style={[styles.tName, strong && styles.bold]} numberOfLines={1}>{name}</Text>
      <Text style={[styles.tNum, strong && styles.bold]}>{num(now)}</Text>
      <Text style={[styles.tNum, strong && styles.bold]}>{num(then)}</Text>
      <Text style={[styles.tNum, now - then < 0 && styles.red, strong && styles.bold]}>{signed(now - then)}</Text>
      <Text style={[styles.tPct, now - then < 0 && styles.red, strong && styles.bold]}>{`${pct(now, then) >= 0 ? '+' : ''}${pct(now, then).toFixed(1)}%`}</Text>
    </View>
  );
  const priorNet = u.priorRevenue - u.priorCosts;
  return (
    <FinPanel icon="doc" title="Profit and Loss Statement (YTD)" onAll={() => u.generate('Profit & Loss')} allLabel="Generate P&L" style={styles.flex}>
      {head}
      <Text style={styles.group}>Revenue</Text>
      {u.income.map((x) => row(x.name, x.now, x.then))}
      {row('Total Revenue', u.st.revenue, u.priorRevenue, styles.sumGreen, true)}
      <Text style={styles.group}>Expenses</Text>
      {u.costs.map((x) => row(x.name, x.now, x.then))}
      {row('Total Expenses', u.st.expenses, u.priorCosts, styles.sumRed, true)}
      {row('Net Profit', u.pl.netProfit, priorNet, styles.sumGreen, true)}
      <View style={styles.tRow}>
        <Text style={styles.tName}>Gross profit • operating profit • net margin</Text>
        <Text style={[styles.tWide]}>{`${ugx(u.pl.grossProfit)} • ${ugx(u.pl.operatingProfit)} • ${u.pl.margin}%`}</Text>
      </View>
    </FinPanel>
  );
}

function Balance({ u }: { u: U }) {
  const b = u.bs;
  return (
    <FinPanel icon="building" title="Balance Sheet Snapshot (Oct 31, 2026)" onAll={() => u.generate('Balance Sheet')} allLabel="Generate">
      <SumLine icon="layers" tone="blue" strong label="Assets" value={ugx(b.totalAssets)} />
      <SumLine label="Current Assets" value={num(b.currentAssets)} />
      <SumLine label="Non-Current Assets" value={num(b.nonCurrentAssets)} />
      <SumLine icon="layers" tone="red" strong label="Liabilities" value={ugx(b.currentLiabilities + b.nonCurrentLiabilities)} />
      <SumLine label="Current Liabilities" value={num(b.currentLiabilities)} />
      <SumLine label="Non-Current Liabilities" value={num(b.nonCurrentLiabilities)} />
      <SumLine icon="shield" tone="purple" strong label="Equity" value={ugx(b.shareCapital + b.retainedEarnings)} />
      <SumLine label="Share Capital" value={num(b.shareCapital)} />
      <SumLine label="Retained Earnings (incl. this year)" value={num(b.retainedEarnings)} />
      <SumLine icon={b.balanced ? 'check' : 'alert'} tone={b.balanced ? 'green' : 'red'} strong label="Total Liabilities & Equity" value={ugx(b.totalLiabilitiesAndEquity)} />
    </FinPanel>
  );
}

function CashSummary({ u }: { u: U }) {
  return (
    <FinPanel icon="sync" title="Cash Flow Summary (YTD)" onAll={() => u.generate('Cash Flow')} allLabel="Generate">
      <SumLine icon="plus" tone="green" label="Operating Cash Flow" value={num(u.cf.operating)} />
      <SumLine icon="minus" tone="red" label="Investing Cash Flow" value={signed(u.cf.investing)} />
      <SumLine icon="minus" tone="red" label="Financing Cash Flow" value={signed(u.cf.financing)} />
      <SumLine icon="layers" tone="green" strong label="Net Increase in Cash" value={num(u.netCash)} />
      <Text style={styles.cell}>{`Opening cash ${ugx(u.closingCash - u.netCash)} + ${num(u.netCash)} = ledger bank balance ${ugx(u.closingCash)}.`}</Text>
    </FinPanel>
  );
}

function Audit({ u }: { u: U }) {
  return (
    <FinPanel icon="shield" title="Audit & Compliance">
      <SumLine icon="check" tone="green" label="Ledger checksum (posted journals)" value={u.sum} />
      <SumLine icon="check" tone={u.bs.balanced ? 'green' : 'red'} label="Balance sheet balances" value={u.bs.balanced ? 'Yes' : 'No'} />
      {u.made.length ? (
        u.made.map((r) => (
          <View key={r.id} style={styles.line}>
            <Text style={[styles.td, styles.flex]}>{`${r.id} • ${r.kind} • ${r.period}`}</Text>
            <Text style={styles.cell}>{`${r.by} • ${r.at} • #${r.checksum}`}</Text>
          </View>
        ))
      ) : (
        <Text style={styles.cell}>No reports generated in this session yet. Generated reports are listed here with who ran them and the ledger checksum.</Text>
      )}
    </FinPanel>
  );
}

/** Maple Command › Finance › Platform Financial Reports on the desktop reference. */
export function ReportsDesk({ c, live }: { c: CommandData | ReportsData; live?: ReportsLive }) {
  const u = useReports(c.platformFinance, live);
  return (
    <FinDesk c={c} sub="Reports" search={REPORTS_SEARCH} promo={REPORTS_PROMO}>
      <FinHead
        title="Platform Financial Reports"
        subtitle="Auditable financial statements, general ledger and management reports for Maple's business."
        right={
          <>
            <RangeBox value={u.period} options={u.P.periods} onChange={u.setPeriod} width={250} />
            <PrimaryBtn label="Generate Report" icon="plus" onPress={() => u.generate()} />
            <OutlineBtn label="Export" icon="download" chevron onPress={u.exportAll} />
          </>
        }
      />
      <FinTabs
        tabs={TABS}
        active={u.tab}
        onChange={(next) => {
          if (next === 'General Ledger') return router.push('/command/finance/accounting');
          u.setTab(next);
        }}
      />
      <FinStats items={u.stats} />
      {u.tab === 'Overview' ? (
        <View style={styles.row}>
          <View style={[styles.flex, styles.stack]}>
            <View style={styles.row}>
              <Trend u={u} />
              <Streams u={u} />
            </View>
            <View style={styles.row}>
              <PnL u={u} />
              <View style={[styles.mid, styles.stack]}>
                <Balance u={u} />
                <CashSummary u={u} />
              </View>
            </View>
          </View>
          <View style={styles.side}>
            <Statements u={u} />
            <Management u={u} />
            <Audit u={u} />
          </View>
        </View>
      ) : (
        <View style={styles.row}>
          <View style={[styles.flex, styles.stack]}>
            {u.tab === 'Profit & Loss (P&L)' ? (
              <>
                <PnL u={u} />
                <Trend u={u} />
              </>
            ) : null}
            {u.tab === 'Balance Sheet' || u.tab === 'Changes in Equity' ? <Balance u={u} /> : null}
            {u.tab === 'Cash Flow' ? <CashSummary u={u} /> : null}
            {u.tab === 'Management Reports' ? <Management u={u} /> : null}
            {u.tab === 'Audit & Compliance' ? <Audit u={u} /> : null}
          </View>
          <View style={styles.side}>
            <Statements u={u} />
            {u.tab !== 'Management Reports' ? <Management u={u} /> : null}
          </View>
        </View>
      )}
      <FormModal ask={u.ask} onClose={() => u.setAsk(null)} />
    </FinDesk>
  );
}

/** The phone version: statement tiles, the statements list and summaries. */
export function ReportsPhone({ c, live }: { c: CommandData | ReportsData; live?: ReportsLive }) {
  const u = useReports(c.platformFinance, live);
  return (
    <FinPhone c={c} title="Financial Reports" subtitle="Auditable statements built from the ledger.">
      <FinStats items={u.stats} phone title="Results at a Glance" />
      <PrimaryBtn label="Generate Report" icon="plus" onPress={() => u.generate()} />
      <FinTabs tabs={TABS} active={u.tab} onChange={u.setTab} phone />
      <Statements u={u} />
      <Balance u={u} />
      <CashSummary u={u} />
      <Streams u={u} phone />
      <Trend u={u} phone />
      <Management u={u} />
      <Audit u={u} />
      <FormModal ask={u.ask} onClose={() => u.setAsk(null)} />
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stack: { gap: 12 },
  // Accounting's rail of right-hand cards is 360 wide.
  side: { width: 360, gap: 12 },
  mid: { width: 380 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  cell: { fontSize: 10.5, color: BODY },
  td: { fontSize: 12, color: NAVY },
  tdStrong: { fontSize: 12, fontWeight: '800', color: NAVY },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 16 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: LINE },
  line: { gap: 2, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: LINE },
  tRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3, paddingHorizontal: 6 },
  tHead: { borderBottomWidth: 1, borderBottomColor: LINE },
  th: { fontWeight: '700', color: BODY },
  tName: { flex: 1, minWidth: 0, fontSize: 10.5, color: NAVY },
  tNum: { width: 88, textAlign: 'right', fontSize: 10.5, color: NAVY },
  tPct: { width: 62, textAlign: 'right', fontSize: 10.5, color: NAVY },
  tWide: { textAlign: 'right', fontSize: 10.5, fontWeight: '700', color: NAVY },
  group: { marginTop: 4, paddingHorizontal: 6, fontSize: 11, fontWeight: '800', color: NAVY },
  bold: { fontWeight: '800' },
  red: { color: RED },
  sumGreen: { backgroundColor: TONES.green.soft, borderRadius: 6 },
  sumRed: { backgroundColor: TONES.red.soft, borderRadius: 6 },
});
