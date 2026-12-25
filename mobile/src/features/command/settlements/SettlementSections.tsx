/**
 * The Settlements page's sections, as the approved mockup draws them: Reconciliation progress (the month's batches
 * by state), Settlement flow (gross less fees and refunds is what the providers should deposit), Top differences
 * (each provider's unexplained difference) and the Settlement batches table with its provider chips, search,
 * status filter and pages. Each takes the page's figures and calls back for what the admin does.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple } from '@/constants/maple';
import { BODY, LINE, MUTED, NAVY, WHITE } from '@/features/portal/tokens';
import { Donut, DonutLabel } from '@/features/school/kit/Charts';

import { Card, CardTitle, Diff, diffColor, ProviderMark, StatusPill } from './SettlementParts';
import { ALL_PROVIDERS, num, type Overview, type SettlementRow, signed, STATUSES } from './settlements-model';

const PROGRESS = [
  { key: 'reconciled', label: 'Reconciled', color: Maple.success },
  { key: 'pending', label: 'Pending', color: Maple.blue },
  { key: 'exceptions', label: 'Exceptions', color: Maple.warning },
] as const;

export function Progress({ o, phone }: { o: Overview; phone: boolean }) {
  const slices = PROGRESS.map((p) => ({ value: o.counts[p.key], color: p.color }));
  return (
    <Card style={styles.flex}>
      <CardTitle>Reconciliation progress</CardTitle>
      <View style={[styles.progress, phone && styles.progressPhone]}>
        <Donut slices={o.counts.total ? slices : [{ value: 1, color: LINE }]} size={phone ? 150 : 176} stroke={phone ? 22 : 26}>
          <DonutLabel value={String(o.counts.total)} caption={o.counts.total === 1 ? 'batch' : 'batches'} size={phone ? 30 : 38} />
        </Donut>
        <View style={[styles.flex, styles.legend]}>
          {PROGRESS.map((p, i) => (
            <View key={p.key} style={[styles.legendRow, i > 0 && styles.ruleTop]}>
              <View style={[styles.dot, { backgroundColor: p.color }]} />
              <Text style={[styles.legendLabel, styles.flex]}>{p.label}</Text>
              <Text style={styles.legendValue}>{o.counts[p.key]}</Text>
            </View>
          ))}
        </View>
      </View>
    </Card>
  );
}

export function Flow({ o }: { o: Overview }) {
  const lines = [
    { label: 'Gross payments', value: num(o.flow.gross) },
    { label: 'Provider fees', value: o.flow.fees ? signed(-o.flow.fees) : '0' },
    { label: 'Refunds', value: o.flow.refunds ? signed(-o.flow.refunds) : '0' },
  ];
  return (
    <Card style={styles.flex}>
      <CardTitle>Settlement flow</CardTitle>
      <View style={styles.flow}>
        {lines.map((l) => (
          <View key={l.label} style={styles.flowRow}>
            <Text style={styles.flowLabel}>{l.label}</Text>
            <Text style={styles.flowValue}>{l.value}</Text>
          </View>
        ))}
        <View style={[styles.flowRow, styles.flowTotal]}>
          <Text style={styles.flowStrong}>Expected</Text>
          <Text style={[styles.flowStrong, styles.flowBig]}>{num(o.flow.expected)}</Text>
        </View>
      </View>
    </Card>
  );
}

export function TopDifferences({ o, onReview }: { o: Overview; onReview: () => void }) {
  return (
    <Card style={styles.flex}>
      <CardTitle>Top differences</CardTitle>
      <View style={styles.diffs}>
        {o.top.length ? (
          o.top.map((t) => (
            <View key={t.provider} style={styles.diffRow}>
              <ProviderMark provider={t.provider} size={46} />
              <View style={[styles.flex, styles.diffBody]}>
                <View style={styles.diffHead}>
                  <Text style={[styles.diffName, styles.flex]} numberOfLines={1}>
                    {t.provider}
                  </Text>
                  <Diff n={t.amount} style={styles.diffAmount} />
                </View>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${Math.max(6, Math.round(t.share * 100))}%`, backgroundColor: t.amount < 0 ? Maple.warning : Maple.blue }]} />
                </View>
              </View>
            </View>
          ))
        ) : (
          <Text style={styles.empty}>Every matched batch agrees with its deposit.</Text>
        )}
      </View>
      <Pressable style={styles.link} onPress={onReview} accessibilityRole="link">
        <Text style={styles.linkText}>Review exceptions</Text>
        <Icon name="arrowRight" size={18} color={Maple.blue} />
      </Pressable>
    </Card>
  );
}

export interface TableView {
  provider: string;
  setProvider: (p: string) => void;
  query: string;
  setQuery: (q: string) => void;
  status: string;
  setStatus: (s: string) => void;
}

const COLUMNS = [
  { key: 'batch', label: 'Provider / batch', flex: 2.2, align: 'left' },
  { key: 'date', label: 'Date', flex: 0.9, align: 'left' },
  { key: 'payments', label: 'Payments', flex: 0.9, align: 'right' },
  { key: 'gross', label: 'Gross', flex: 1.2, align: 'right' },
  { key: 'fees', label: 'Fees', flex: 1, align: 'right' },
  { key: 'refunds', label: 'Refunds', flex: 1, align: 'right' },
  { key: 'expected', label: 'Expected', flex: 1.2, align: 'right' },
  { key: 'matched', label: 'Matched', flex: 1.2, align: 'right' },
  { key: 'difference', label: 'Difference', flex: 1.1, align: 'right' },
  { key: 'status', label: 'Status', flex: 1.3, align: 'left' },
] as const;

/** The table's filters: provider chips, the search box and the status filter. */
function Filters({ v, providers, phone }: { v: TableView; providers: readonly string[]; phone: boolean }) {
  const [open, setOpen] = useState(false);
  const filtered = v.status !== STATUSES[0];
  return (
    <>
      <View style={[styles.tools, phone && styles.toolsPhone]}>
        <View style={[styles.search, phone && styles.flex]}>
          <Icon name="search" size={20} color={MUTED} />
          <TextInput value={v.query} onChangeText={v.setQuery} placeholder="Search batch, provider or reference" placeholderTextColor={MUTED} style={styles.searchInput} accessibilityLabel="Search batch, provider or reference" />
        </View>
        <Pressable style={[styles.filterBtn, (open || filtered) && styles.filterOn]} onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
          <Icon name="filter" size={18} color={NAVY} />
          <Text style={styles.filterText}>{filtered ? `Filters (1)` : 'Filters'}</Text>
        </Pressable>
      </View>
      {open ? (
        <View style={styles.chips}>
          {STATUSES.map((s) => (
            <Chip key={s} label={s} on={v.status === s} onPress={() => v.setStatus(s)} />
          ))}
        </View>
      ) : null}
      <View style={styles.chips} accessibilityRole="tablist">
        {[ALL_PROVIDERS, ...providers].map((p) => (
          <Chip key={p} label={p} on={v.provider === p} onPress={() => v.setProvider(p)} mark={p === ALL_PROVIDERS ? undefined : p} />
        ))}
      </View>
    </>
  );
}

function Chip({ label, on, onPress, mark }: { label: string; on: boolean; onPress: () => void; mark?: string }) {
  return (
    <Pressable style={[styles.chip, on && styles.chipOn]} onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: on }}>
      {mark ? <ProviderMark provider={mark} size={28} /> : null}
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export const PER_PAGE = 4;

export function BatchesTable({ rows, providers, v, phone, onOpen }: { rows: readonly SettlementRow[]; providers: readonly string[]; v: TableView; phone: boolean; onOpen: (r: SettlementRow) => void }) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const p = Math.min(page, pages);
  const shown = rows.slice((p - 1) * PER_PAGE, p * PER_PAGE);
  const first = rows.length ? (p - 1) * PER_PAGE + 1 : 0;
  return (
    <Card style={styles.batches}>
      <View style={[styles.batchHead, phone && styles.toolsPhone]}>
        <View style={styles.batchTitle}>
          <Text style={styles.bigTitle} accessibilityRole="header">
            Settlement batches
          </Text>
          <Text style={styles.unit}>Amounts in UGX</Text>
        </View>
        {phone ? null : <Filters v={v} providers={providers} phone={false} />}
      </View>
      {phone ? <Filters v={v} providers={providers} phone /> : null}
      {phone ? (
        <View>
          {shown.map((r) => (
            <PhoneBatch key={r.ref} r={r} onOpen={onOpen} />
          ))}
        </View>
      ) : (
        <View>
          <View style={styles.headRow}>
            {COLUMNS.map((c) => (
              <Text key={c.key} style={[styles.th, c.key === 'status' && styles.statusCell, { flex: c.flex, textAlign: c.align }]} numberOfLines={1}>
                {c.label.toUpperCase()}
              </Text>
            ))}
            <Icon name="more" size={20} color={BODY} />
          </View>
          {shown.map((r) => (
            <DeskBatch key={r.ref} r={r} onOpen={onOpen} />
          ))}
        </View>
      )}
      {rows.length ? null : <Text style={styles.empty}>No settlement batches here.</Text>}
      <View style={styles.pager}>
        <Text style={styles.pagerText}>{`${first}–${first ? first + shown.length - 1 : 0} of ${rows.length} ${rows.length === 1 ? 'batch' : 'batches'}`}</Text>
        <View style={styles.pages}>
          <PageBtn icon="chevronLeft" label="Previous page" off={p <= 1} onPress={() => setPage(p - 1)} />
          {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
            <Pressable key={n} style={[styles.pageNum, n === p && styles.pageOn]} onPress={() => setPage(n)} accessibilityRole="button" accessibilityLabel={`Page ${n}`} accessibilityState={{ selected: n === p }}>
              <Text style={[styles.pageText, n === p && styles.pageTextOn]}>{n}</Text>
            </Pressable>
          ))}
          <PageBtn icon="chevronRight" label="Next page" off={p >= pages} onPress={() => setPage(p + 1)} />
        </View>
      </View>
    </Card>
  );
}

function PageBtn({ icon, label, off, onPress }: { icon: 'chevronLeft' | 'chevronRight'; label: string; off: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.pageBtn, off && styles.off]} onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }}>
      <Icon name={icon} size={18} color={NAVY} />
    </Pressable>
  );
}

function DeskBatch({ r, onOpen }: { r: SettlementRow; onOpen: (r: SettlementRow) => void }) {
  const cells: Readonly<Record<string, string>> = {
    date: r.dayLabel,
    payments: num(r.payments),
    gross: num(r.gross),
    fees: num(r.fees),
    refunds: num(r.refunds),
    expected: num(r.expected),
    matched: r.matched === null ? '—' : num(r.matched),
  };
  return (
    <Pressable style={styles.row} onPress={() => onOpen(r)} accessibilityRole="button" accessibilityLabel={`${r.provider} ${r.ref}, ${r.status}`}>
      {COLUMNS.map((c) => {
        if (c.key === 'batch') {
          return (
            <View key={c.key} style={[styles.batchCell, { flex: c.flex }]}>
              <ProviderMark provider={r.provider} size={44} />
              <View style={styles.flex}>
                <Text style={styles.provider} numberOfLines={1}>
                  {r.provider}
                </Text>
                <Text style={styles.ref}>{r.ref}</Text>
              </View>
            </View>
          );
        }
        if (c.key === 'difference') return <Diff key={c.key} n={r.difference} style={[styles.td, styles.right, { flex: c.flex }]} />;
        if (c.key === 'status') {
          return (
            <View key={c.key} style={[styles.statusCell, { flex: c.flex }]}>
              <StatusPill status={r.status} />
            </View>
          );
        }
        return (
          <Text key={c.key} style={[styles.td, { flex: c.flex, textAlign: c.align }]} numberOfLines={1}>
            {cells[c.key]}
          </Text>
        );
      })}
      <Icon name="more" size={20} color={NAVY} />
    </Pressable>
  );
}

function PhoneBatch({ r, onOpen }: { r: SettlementRow; onOpen: (r: SettlementRow) => void }) {
  return (
    <Pressable style={styles.phoneRow} onPress={() => onOpen(r)} accessibilityRole="button" accessibilityLabel={`${r.provider} ${r.ref}, ${r.status}`}>
      <ProviderMark provider={r.provider} size={42} />
      <View style={[styles.flex, styles.phoneBody]}>
        <View style={styles.diffHead}>
          <Text style={[styles.provider, styles.flex]} numberOfLines={1}>
            {r.provider}
          </Text>
          <StatusPill status={r.status} />
        </View>
        <Text style={styles.ref}>{`${r.ref} · ${r.dayLabel} · ${num(r.payments)} payments`}</Text>
        <View style={styles.diffHead}>
          <Text style={[styles.phoneFig, styles.flex]}>{`Expected ${num(r.expected)}`}</Text>
          <Text style={[styles.phoneFig, { color: diffColor(r.difference) }]}>{r.difference === null ? 'Not matched' : signed(r.difference)}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  ruleTop: { borderTopWidth: 1, borderColor: LINE },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 28, marginTop: 18 },
  progressPhone: { gap: 18 },
  legend: { gap: 0 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  legendLabel: { fontSize: 16, color: NAVY },
  legendValue: { fontSize: 16, fontWeight: '700', color: NAVY },
  flow: { marginTop: 14, gap: 4 },
  flowRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 7 },
  flowLabel: { fontSize: 16, color: NAVY },
  flowValue: { fontSize: 16, color: NAVY, fontVariant: ['tabular-nums'] },
  flowTotal: { marginTop: 8, paddingTop: 16, borderTopWidth: 1, borderColor: LINE },
  flowStrong: { fontSize: 18, fontWeight: '800', color: NAVY },
  flowBig: { fontSize: 20, fontVariant: ['tabular-nums'] },
  diffs: { marginTop: 16, gap: 18, flex: 1 },
  diffRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingBottom: 16, borderBottomWidth: 1, borderColor: LINE },
  diffBody: { gap: 10 },
  diffHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  diffName: { fontSize: 16, fontWeight: '700', color: NAVY },
  diffAmount: { fontSize: 17 },
  track: { height: 8, borderRadius: 4, backgroundColor: Maple.blueSoft, overflow: 'hidden', marginRight: 34 },
  fill: { height: 8, borderRadius: 4 },
  empty: { fontSize: 14, color: BODY, paddingVertical: 12 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14, alignSelf: 'flex-start' },
  linkText: { fontSize: 16, fontWeight: '700', color: Maple.blue },
  batches: { gap: 14, paddingBottom: 14 },
  batchHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' },
  batchTitle: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 14 },
  bigTitle: { fontSize: 26, fontWeight: '800', color: NAVY, letterSpacing: -0.3 },
  unit: { fontSize: 14, color: BODY },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toolsPhone: { width: '100%' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, width: 380, height: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  searchInput: { flex: 1, minWidth: 0, height: 42, fontSize: 15, color: NAVY },
  filterBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 16, borderRadius: 10, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  filterOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  filterText: { fontSize: 15, fontWeight: '700', color: NAVY },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  chipOn: { borderColor: Maple.blue, backgroundColor: Maple.blue, paddingHorizontal: 20 },
  chipText: { fontSize: 15, fontWeight: '600', color: NAVY },
  chipTextOn: { color: WHITE },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 44, paddingHorizontal: 12, borderRadius: 8, backgroundColor: Maple.subtle },
  th: { fontSize: 12.5, fontWeight: '700', letterSpacing: 0.6, color: BODY },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 76, paddingHorizontal: 12, borderBottomWidth: 1, borderColor: LINE },
  batchCell: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  provider: { fontSize: 16, fontWeight: '700', color: NAVY },
  ref: { marginTop: 2, fontSize: 14, color: BODY },
  td: { fontSize: 16, color: NAVY, fontVariant: ['tabular-nums'] },
  right: { textAlign: 'right' },
  statusCell: { paddingLeft: 14 },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, paddingHorizontal: 4 },
  pagerText: { fontSize: 15, color: NAVY },
  pages: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pageBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, borderColor: LINE, alignItems: 'center', justifyContent: 'center', backgroundColor: WHITE },
  off: { opacity: 0.4 },
  pageNum: { minWidth: 34, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  pageOn: { backgroundColor: Maple.blue },
  pageText: { fontSize: 15, fontWeight: '600', color: NAVY },
  pageTextOn: { color: WHITE },
  phoneRow: { flexDirection: 'row', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderColor: LINE },
  phoneBody: { gap: 4 },
  phoneFig: { fontSize: 13.5, fontWeight: '600', color: NAVY },
});
