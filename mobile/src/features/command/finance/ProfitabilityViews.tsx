import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ComboChart } from '@/features/command/kit/CmdCharts';
import { type Kpi, OutlineBtn, RangeBox } from '@/features/command/kit/CmdParts';
import type { CommandData } from '@/features/command/kit/CommandRoute';
import { segmentTable, type SegmentWeights, type Totals, unitEconomics } from '@/features/command/logic/profitability';
import { profitAndLoss } from '@/features/command/logic/reports';
import { BLUE, BODY, LINE, NAVY, RED, TONES, WHITE } from '@/features/portal/tokens';
import { type Account, accountBalance, type Entry } from '@/features/school/accounting/books';
import { toast } from '@/lib/toast';

import { CheckList, FinDesk, FinHead, type FinMe, FinPanel, FinPhone, FinStats, FinTabs, type Mark, num, type Promo, RingLegend, ugx } from './FinKit';
import { Maple } from '@/constants/maple';

export type ProfitabilityDim = 'By Region' | 'By Curriculum' | 'By Subscription Plan' | 'By Channel';

export interface ProfitabilityOps {
  readonly learners: { readonly paying: number; readonly newYtd: number; readonly monthlyChurn: number; readonly months: number };
  readonly dimensions: Readonly<Record<ProfitabilityDim, readonly SegmentWeights[]>>;
  readonly costSplit: readonly {
    readonly account: string;
    readonly parts: readonly { readonly name: string; readonly amount: number; readonly icon: 'cloud' | 'video' | 'sparkle' | 'wallet' | 'people' | 'database' | 'settings' }[];
  }[];
  readonly courses: readonly { readonly name: string; readonly learners: number; readonly revenue: number; readonly directRatio: number }[];
  readonly profitTrend: { readonly labels: readonly string[]; readonly revenue: readonly number[]; readonly direct: readonly number[] };
}

export interface ProfitabilityData {
  readonly platformFinance: {
    readonly me: FinMe;
    readonly ledger: { readonly accounts: readonly Account[]; readonly entries: readonly Entry[] };
    readonly ops: ProfitabilityOps;
  };
}

export interface ProfitabilityLive {
  readonly periods?: readonly string[];
  readonly exportPack: (period: string) => void;
}

type C = ProfitabilityData['platformFinance'];
type Dim = ProfitabilityDim;
const DIMS: readonly Dim[] = ['By Region', 'By Curriculum', 'By Subscription Plan', 'By Channel'];
const TABS = ['Overview', ...DIMS, 'By Subject', 'Unit Economics', 'Cost Breakdown'] as const;
const RING = [Maple.blue, Maple.successText, Maple.warning, Maple.blue, Maple.error, Maple.faint] as const;
export const PROFITABILITY_PROMO: Promo = { icon: 'chart', color: Maple.blue, title: 'Unit Economics & Profitability', body: 'Profitability by region, curriculum, subject, plan and channel.' };
export const PROFITABILITY_SEARCH = 'Search by region, curriculum, institution, subject, or plan...';
const PERIODS = ['Jan 1 – Oct 31, 2026 (YTD)'];
const pct = (n: number) => `${n.toFixed(1)}%`;
const safePct = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);
/** Table money in millions, so seven columns fit. */
const mn = (n: number) => `${(n / 1e6).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M`;

function useProfit(c: C, live?: ProfitabilityLive) {
  const L = c.ledger;
  const O = c.ops;
  const periods = live?.periods?.length ? live.periods : PERIODS;
  const [period, setPeriod] = useState(periods[0]);
  const [tab, setTab] = useState<string>(TABS[0]);
  const [dim, setDim] = useState<Dim>('By Region');
  const bal = (code: string) => accountBalance(code, L.entries, L.accounts);
  const pl = profitAndLoss(L.accounts, L.entries);
  // Direct delivery: cost of sales plus the cloud, LiveKit, storage and AI accounts. Acquisition: marketing. The rest is shared overhead.
  const direct = pl.costOfSales + bal('6200') + bal('6210');
  const acquisition = bal('6300');
  const overhead = pl.operatingExpenses - bal('6200') - bal('6210') - acquisition;
  const totals: Totals = {
    revenue: pl.revenue,
    direct,
    acquisition,
    overhead,
    learners: O.learners.paying || 1,
    newLearners: O.learners.newYtd || 1,
    monthlyChurn: O.learners.monthlyChurn || 0.01,
    months: O.learners.months || 10,
  };
  const gross = pl.revenue - direct;
  const contribution = gross - acquisition;
  const operating = contribution - overhead;
  const ue = unitEconomics(totals);
  const rows = (d: Dim) => (O.dimensions[d]?.length ? segmentTable(totals, O.dimensions[d]) : []);
  const shared = pl.revenue ? (acquisition + overhead) / pl.revenue : 0;
  const courses = O.courses.map((x) => ({ ...x, margin: x.revenue ? ((x.revenue * (1 - x.directRatio) - x.revenue * shared) / x.revenue) * 100 : 0 })).sort((a, b) => b.margin - a.margin);
  const costLines = O.costSplit.flatMap((s) => s.parts);
  const splitOk = O.costSplit.every((s) => s.parts.reduce((a, p) => a + p.amount, 0) === bal(s.account));
  const pick = (t: string) => {
    setTab(t);
    if ((DIMS as readonly string[]).includes(t)) setDim(t as Dim);
  };
  const exportAll = () => {
    if (live) {
      live.exportPack(period);
      return;
    }
    toast(`Profitability pack exported: ${DIMS.length} dimensions, subjects, unit economics and cost structure (XLSX). Shared costs allocated by revenue share.`);
  };

  const stats: readonly Kpi[] = [
    { label: 'Total Revenue (YTD)', value: ugx(pl.revenue), caption: 'excl. interest', icon: 'layers', tone: 'green' },
    { label: 'Total Direct Costs', value: ugx(direct), icon: 'database', tone: 'orange', valueTone: 'red' },
    { label: 'Gross Profit', value: ugx(gross), caption: `Margin ${pct(safePct(gross, pl.revenue))}`, icon: 'layers', tone: 'purple' },
    { label: 'Operating Profit', value: ugx(operating), caption: `Margin ${pct(safePct(operating, pl.revenue))}`, icon: 'chart', tone: 'blue' },
    { label: 'Contribution per Learner', value: `UGX ${num(O.learners.paying ? contribution / O.learners.paying : 0)}`, icon: 'check', tone: 'green' },
    { label: 'Paying Learners', value: num(O.learners.paying), caption: `${num(O.learners.newYtd)} new this year`, icon: 'people', tone: 'blue' },
  ];
  const regions = rows('By Region');
  const curricula = rows('By Curriculum');
  const plans = rows('By Subscription Plan');
  const best = <T extends { name: string; operatingMargin: number }>(xs: readonly T[]) => [...xs].sort((a, b) => b.operatingMargin - a.operatingMargin)[0] ?? { name: '—', operatingMargin: 0 };
  const worst = <T extends { name: string; operatingMargin: number }>(xs: readonly T[]) => [...xs].sort((a, b) => a.operatingMargin - b.operatingMargin)[0] ?? { name: '—', operatingMargin: 0 };
  const infraShare = safePct(bal('6200') + bal('6210'), pl.revenue);
  const insights: readonly { mark: Mark; text: string }[] = [
    { mark: 'ok', text: `Operating margin ${pct(safePct(operating, pl.revenue))}; gross margin ${pct(safePct(gross, pl.revenue))}; contribution ${pct(safePct(contribution, pl.revenue))}.` },
    { mark: 'ok', text: `Highest margin by curriculum: ${best(curricula).name} (${pct(best(curricula).operatingMargin)}).` },
    { mark: infraShare > 6 ? 'warn' : 'ok', text: `Cloud, LiveKit, storage and AI are ${pct(infraShare)} of revenue. Optimise usage.` },
    { mark: 'ok', text: `${best(plans).name} has the highest plan margin (${pct(best(plans).operatingMargin)}). Grow uptake.` },
    { mark: 'info', text: `Lowest regional margin: ${worst(regions).name} (${pct(worst(regions).operatingMargin)}). LTV:CAC ${ue.ltvToCac}x, payback ${ue.paybackMonths} months.` },
  ];
  return { L, O, periods, period, setPeriod, tab, setTab: pick, dim, setDim, totals, pl, direct, acquisition, overhead, gross, contribution, operating, ue, rows, courses, costLines, splitOk, stats, insights, exportAll };
}
type U = ReturnType<typeof useProfit>;

function Trend({ u, phone = false }: { u: U; phone?: boolean }) {
  const f = u.O.profitTrend;
  const share = u.pl.revenue ? (u.acquisition + u.overhead) / u.pl.revenue : 0;
  const op = f.revenue.map((v, i) => Math.round(v - f.direct[i] - v * share));
  return (
    <FinPanel icon="chart" title="Revenue, Cost & Profit Trend" style={!phone && styles.flex}>
      <ComboChart
        labels={f.labels}
        bars={[
          { name: 'Revenue', color: Maple.blue, values: f.revenue },
          { name: 'Direct Costs', color: Maple.blueLine, values: f.direct },
        ]}
        line={{ name: 'Operating Profit', color: Maple.successText, values: op, dots: true }}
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
            ['Direct Costs', Maple.blueLine],
            ['Operating Profit', Maple.successText],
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

function ByCurriculum({ u, phone = false }: { u: U; phone?: boolean }) {
  const rows = u.rows('By Curriculum');
  return (
    <FinPanel icon="poll" title="Revenue by Curriculum" style={!phone && styles.flex}>
      <RingLegend phone={phone} size={150} center={`UGX ${(u.pl.revenue / 1e9).toFixed(2)}B`} caption="Total Revenue" parts={rows.map((r, i) => ({ label: r.name, value: r.revenue, color: RING[i % RING.length] }))} />
    </FinPanel>
  );
}

function CostStructure({ u }: { u: U }) {
  return (
    <FinPanel icon="layers" title="Platform Cost Structure (YTD)">
      <View style={[styles.cRow, styles.cHead]}>
        <Text style={[styles.th, styles.flex]}>Cost Category</Text>
        <Text style={[styles.th, styles.cAmt]}>Amount (UGX)</Text>
        <Text style={[styles.th, styles.cPct]}>% of Rev.</Text>
      </View>
      {u.costLines.map((x) => (
        <View key={x.name} style={styles.cRow}>
          <Icon name={x.icon} size={15} color={BLUE} />
          <Text style={[styles.td, styles.flex]} numberOfLines={2}>{x.name}</Text>
          <Text style={[styles.td, styles.cAmt]}>{num(x.amount)}</Text>
          <Text style={[styles.td, styles.cPct]}>{pct(safePct(x.amount, u.pl.revenue))}</Text>
        </View>
      ))}
      <View style={[styles.cRow, styles.cTotal]}>
        <Text style={[styles.tdStrong, styles.flex]}>{u.splitOk ? 'Total Direct Costs (ties to ledger)' : 'Total Direct Costs – does not tie to ledger'}</Text>
        <Text style={[styles.tdStrong, styles.cAmt]}>{num(u.direct)}</Text>
        <Text style={[styles.tdStrong, styles.cPct]}>{pct(safePct(u.direct, u.pl.revenue))}</Text>
      </View>
    </FinPanel>
  );
}

function Dimension({ u }: { u: U }) {
  const rows = u.rows(u.dim);
  const sum = (k: 'revenue' | 'direct' | 'grossProfit' | 'contribution' | 'operatingProfit') => rows.reduce((s, r) => s + r[k], 0);
  const cell = (v: string, w: object, bold = false, red = false) => <Text style={[styles.dNum, w, bold && styles.bold, red && styles.red]}>{v}</Text>;
  return (
    <FinPanel icon="grid" title="Profitability by Dimension">
      <View style={styles.dimTabs}>
        {DIMS.map((d) => (
          <Pressable key={d} style={[styles.dimTab, d === u.dim && styles.dimTabOn]} onPress={() => u.setDim(d)} accessibilityRole="tab" accessibilityState={{ selected: d === u.dim }}>
            <Text style={[styles.dimText, d === u.dim && styles.dimTextOn]}>{d.replace('By ', '').replace('Subscription ', '')}</Text>
          </Pressable>
        ))}
      </View>
      <View style={[styles.dRow, styles.cHead]}>
        <Text style={[styles.th, styles.dName]}>{u.dim.replace('By ', '')}</Text>
        {['Revenue', 'Direct', 'Gross Profit', 'GM %', 'Contribution', 'Op. Profit', 'OM %'].map((h, i) => (
          <Text key={h} style={[styles.th, styles.dNum, i === 3 || i === 6 ? styles.dPct : styles.dMoney]}>{h}</Text>
        ))}
      </View>
      {rows.map((r) => (
        <View key={r.name} style={styles.dRow}>
          <Text style={[styles.td, styles.dName]} numberOfLines={1}>{r.name}</Text>
          {cell(mn(r.revenue), styles.dMoney)}
          {cell(mn(r.direct), styles.dMoney)}
          {cell(mn(r.grossProfit), styles.dMoney)}
          {cell(pct(r.grossMargin), styles.dPct)}
          {cell(mn(r.contribution), styles.dMoney)}
          {cell(mn(r.operatingProfit), styles.dMoney, false, r.operatingProfit < 0)}
          {cell(pct(r.operatingMargin), styles.dPct, false, r.operatingMargin < 0)}
        </View>
      ))}
      <View style={[styles.dRow, styles.cTotalGreen]}>
        <Text style={[styles.tdStrong, styles.dName]}>Total Platform</Text>
        {cell(mn(sum('revenue')), styles.dMoney, true)}
        {cell(mn(sum('direct')), styles.dMoney, true)}
        {cell(mn(sum('grossProfit')), styles.dMoney, true)}
        {cell(pct(safePct(sum('grossProfit'), sum('revenue'))), styles.dPct, true)}
        {cell(mn(sum('contribution')), styles.dMoney, true)}
        {cell(mn(sum('operatingProfit')), styles.dMoney, true)}
        {cell(pct(safePct(sum('operatingProfit'), sum('revenue'))), styles.dPct, true)}
      </View>
      <Text style={styles.cell}>Amounts in UGX millions. Shared costs (marketing and overheads) are allocated by revenue share in every dimension, so each one adds back to the platform total.</Text>
    </FinPanel>
  );
}

function UnitEconomics({ u, phone = false }: { u: U; phone?: boolean }) {
  const e = u.ue;
  const line = (label: string, value: string, tone?: 'green' | 'red', strong = false) => (
    <View style={[styles.uRow, strong && { backgroundColor: TONES.green.soft }]}>
      <Text style={[styles.td, styles.flex, strong && styles.bold]}>{label}</Text>
      <Text style={[styles.td, strong && styles.bold, tone === 'red' && styles.red, tone === 'green' && { color: TONES.green.text }]}>{value}</Text>
    </View>
  );
  return (
    <FinPanel icon="people" title="Unit Economics (per Paying Learner)" style={!phone && styles.ue}>
      {line('Average Revenue per Learner (ARPU, YTD)', `UGX ${num(e.arpu)}`)}
      {line('Direct Delivery Cost per Learner', `(UGX ${num(e.directPerLearner)})`, 'red')}
      {line('Gross Profit per Learner', `UGX ${num(e.grossPerLearner)}`, 'green', true)}
      {line('Gross Margin', pct(e.grossMargin))}
      {line('Operating Profit per Learner', `UGX ${num(e.operatingPerLearner)}`, 'green', true)}
      {line('Customer Acquisition Cost (CAC)', `UGX ${num(e.cac)}`)}
      {line('Lifetime Value (LTV)', `UGX ${num(e.ltv)}`)}
      {line('LTV : CAC', `${e.ltvToCac}x`)}
      {line('CAC Payback', `${e.paybackMonths} months`)}
    </FinPanel>
  );
}

function Plans({ u }: { u: U }) {
  const rows = u.rows('By Subscription Plan');
  return (
    <FinPanel icon="ticket" title="Profitability by Subscription Plan" style={styles.flex}>
      <View style={[styles.dRow, styles.cHead]}>
        <Text style={[styles.th, styles.dName]}>Plan</Text>
        {['Learners', 'Revenue', 'Direct', 'GM %', 'OM %'].map((h, i) => (
          <Text key={h} style={[styles.th, styles.dNum, i >= 3 ? styles.dPct : styles.dMoney]}>{h}</Text>
        ))}
      </View>
      {rows.map((r) => (
        <View key={r.name} style={styles.dRow}>
          <Text style={[styles.td, styles.dName]} numberOfLines={2}>{r.name}</Text>
          <Text style={[styles.dNum, styles.dMoney]}>{num(r.learners)}</Text>
          <Text style={[styles.dNum, styles.dMoney]}>{mn(r.revenue)}</Text>
          <Text style={[styles.dNum, styles.dMoney]}>{mn(r.direct)}</Text>
          <Text style={[styles.dNum, styles.dPct]}>{pct(r.grossMargin)}</Text>
          <Text style={[styles.dNum, styles.dPct]}>{pct(r.operatingMargin)}</Text>
        </View>
      ))}
    </FinPanel>
  );
}

function Courses({ u }: { u: U }) {
  return (
    <FinPanel icon="book" title="Top Performing Subjects (by Operating Margin)" style={styles.flex}>
      <View style={[styles.dRow, styles.cHead]}>
        <Text style={[styles.th, styles.dName]}>Subject</Text>
        <Text style={[styles.th, styles.dNum, styles.dMoney]}>Learners</Text>
        <Text style={[styles.th, styles.dNum, styles.dMoney]}>Revenue</Text>
        <Text style={[styles.th, styles.dNum, styles.dPct]}>OM %</Text>
      </View>
      {u.courses.map((x) => (
        <View key={x.name} style={styles.dRow}>
          <Text style={[styles.td, styles.dName]} numberOfLines={1}>{x.name}</Text>
          <Text style={[styles.dNum, styles.dMoney]}>{num(x.learners)}</Text>
          <Text style={[styles.dNum, styles.dMoney]}>{mn(x.revenue)}</Text>
          <Text style={[styles.dNum, styles.dPct]}>{pct(x.margin)}</Text>
        </View>
      ))}
    </FinPanel>
  );
}

function Insights({ u }: { u: U }) {
  return (
    <FinPanel icon="sparkle" title="Key Insights & Actions">
      <CheckList items={u.insights} />
    </FinPanel>
  );
}

/** Maple Command › Finance › Unit Economics & Profitability on the desktop reference. */
export function ProfitabilityDesk({ c, live }: { c: CommandData | ProfitabilityData; live?: ProfitabilityLive }) {
  const u = useProfit(c.platformFinance, live);
  return (
    <FinDesk c={c} sub="Profitability" search={PROFITABILITY_SEARCH} promo={PROFITABILITY_PROMO}>
      <FinHead
        title="Unit Economics & Profitability"
        subtitle="Profitability by region, curriculum, subject, subscription plan and delivery channel."
        right={
          <>
            <RangeBox value={u.period} options={u.periods} onChange={u.setPeriod} width={250} />
            <OutlineBtn label="Export" icon="download" chevron onPress={u.exportAll} />
          </>
        }
      />
      <FinTabs tabs={TABS} active={u.tab} onChange={u.setTab} />
      <FinStats items={u.stats} />
      {u.tab === 'Overview' ? (
        <View style={styles.row}>
          <View style={[styles.flex, styles.stack]}>
            <View style={styles.row}>
              <Trend u={u} />
              <ByCurriculum u={u} />
            </View>
            <View style={styles.row}>
              <View style={styles.flex}>
                <Dimension u={u} />
              </View>
              <UnitEconomics u={u} />
            </View>
            <View style={styles.row}>
              <Plans u={u} />
              <Courses u={u} />
            </View>
          </View>
          <View style={styles.side}>
            <CostStructure u={u} />
            <Insights u={u} />
          </View>
        </View>
      ) : u.tab === 'By Subject' ? (
        <View style={styles.row}>
          <View style={[styles.flex, styles.stack]}>
            <Courses u={u} />
            <ByCurriculum u={u} />
          </View>
          <View style={styles.side}>
            <Insights u={u} />
          </View>
        </View>
      ) : u.tab === 'Unit Economics' ? (
        <View style={styles.row}>
          <View style={[styles.flex, styles.stack]}>
            <View style={styles.row}>
              <UnitEconomics u={u} />
              <Trend u={u} />
            </View>
            <Plans u={u} />
          </View>
          <View style={styles.side}>
            <Insights u={u} />
          </View>
        </View>
      ) : u.tab === 'Cost Breakdown' ? (
        <View style={styles.row}>
          <View style={[styles.flex, styles.stack]}>
            <CostStructure u={u} />
            <Trend u={u} />
          </View>
          <View style={styles.side}>
            <Insights u={u} />
          </View>
        </View>
      ) : (
        <View style={styles.row}>
          <View style={[styles.flex, styles.stack]}>
            <Dimension u={u} />
            <View style={styles.row}>
              <Plans u={u} />
              <ByCurriculum u={u} />
            </View>
          </View>
          <View style={styles.side}>
            <UnitEconomics u={u} />
            <Insights u={u} />
          </View>
        </View>
      )}
    </FinDesk>
  );
}

/** The phone version: profit tiles, unit economics, cost structure and segment cards. */
export function ProfitabilityPhone({ c, live }: { c: CommandData | ProfitabilityData; live?: ProfitabilityLive }) {
  const u = useProfit(c.platformFinance, live);
  const rows = u.rows(u.dim);
  return (
    <FinPhone c={c} title="Profitability" subtitle="Unit economics by region, curriculum and plan.">
      <FinStats items={u.stats} phone title="Profit at a Glance" />
      <FinTabs tabs={TABS} active={u.tab} onChange={u.setTab} phone />
      {u.tab === 'Overview' || u.tab === 'Unit Economics' ? <UnitEconomics u={u} phone /> : null}
      {u.tab === 'Overview' || (DIMS as readonly string[]).includes(u.tab) ? (
        <FinPanel icon="grid" title={`Profitability ${u.dim.toLowerCase()}`}>
          <View style={styles.dimTabs}>
            {DIMS.map((d) => (
              <Pressable key={d} style={[styles.dimTab, d === u.dim && styles.dimTabOn]} onPress={() => u.setDim(d)} accessibilityRole="tab" accessibilityState={{ selected: d === u.dim }}>
                <Text style={[styles.dimText, d === u.dim && styles.dimTextOn]}>{d.replace('By ', '').replace('Subscription ', '')}</Text>
              </Pressable>
            ))}
          </View>
          {rows.map((r) => (
            <View key={r.name} style={styles.uRow}>
              <View style={styles.flex}>
                <Text style={styles.tdStrong}>{r.name}</Text>
                <Text style={styles.cell}>{`Revenue ${ugx(r.revenue)} • gross ${pct(r.grossMargin)}`}</Text>
              </View>
              <Text style={[styles.tdStrong, r.operatingMargin < 0 && styles.red]}>{pct(r.operatingMargin)}</Text>
            </View>
          ))}
        </FinPanel>
      ) : null}
      {u.tab === 'Overview' || u.tab === 'By Subject' ? <Courses u={u} /> : null}
      {u.tab === 'Overview' || u.tab === 'Cost Breakdown' ? <CostStructure u={u} /> : null}
      {u.tab === 'Overview' || u.tab === 'By Curriculum' || u.tab === 'By Subject' ? <ByCurriculum u={u} phone /> : null}
      {u.tab === 'Overview' || u.tab === 'Unit Economics' || u.tab === 'Cost Breakdown' ? <Trend u={u} phone /> : null}
      <Insights u={u} />
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stack: { gap: 12 },
  // Accounting's rail of right-hand cards is 360 wide.
  side: { width: 360, gap: 12 },
  ue: { width: 300 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  cell: { fontSize: 10.5, color: BODY },
  td: { fontSize: 11.5, color: NAVY },
  tdStrong: { fontSize: 12, fontWeight: '800', color: NAVY },
  th: { fontSize: 10.5, fontWeight: '700', color: BODY },
  bold: { fontWeight: '800' },
  red: { color: RED },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 16 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  cRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5, paddingHorizontal: 4 },
  cHead: { borderBottomWidth: 1, borderBottomColor: LINE },
  cAmt: { width: 104, textAlign: 'right' },
  cPct: { width: 58, textAlign: 'right' },
  cTotal: { borderRadius: 8, backgroundColor: TONES.orange.soft },
  cTotalGreen: { borderRadius: 8, backgroundColor: TONES.green.soft },
  dimTabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dimTab: { height: 28, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  dimTabOn: { borderColor: BLUE, backgroundColor: BLUE },
  dimText: { fontSize: 11, fontWeight: '700', color: NAVY },
  dimTextOn: { color: WHITE },
  dRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5, paddingHorizontal: 4 },
  dName: { flex: 1, minWidth: 0 },
  dNum: { fontSize: 10.5, color: NAVY, textAlign: 'right' },
  dMoney: { width: 64 },
  dPct: { width: 46 },
  uRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 6, borderRadius: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: LINE },
});
