/** The Retention page's cards on a computer (Edwin's desktop reference). */
import { type Href, router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Growth, Maple, Radii, Space } from '@/constants/maple';
import { Card } from '@/features/portal/PortalParts';

import { rated } from './engagement';
import { PickMenu } from './PickMenu';
import { BASES, type By, churnName, cohortPick, cohortPicks, cohortRange, cutFilters, knownReasons, netText, points, REASONS } from './retention';
import { CURVES, CurveChart, CurveMark, TermChart, TrialChart } from './RetentionCharts';
import type { RetentionController } from './retentionController';
import { num, WINDOWS } from './usersGrowth';

type Props = { r: RetentionController };

const NOT_YET = 'This can’t be worked out just now.';
/** Broadcasts are written, checked and sent from their own page; nobody's name goes with the button. */
export const createBroadcast = () => router.push('/command/communications/broadcasts' as Href);

export function BroadcastButton() {
  return (
    <Tap label="Create broadcast" onPress={createBroadcast} style={s.broadcast} hoverStyle={s.broadcastHover}>
      <Icon name="megaphone" size={20} color={Maple.white} />
      <Text style={s.broadcastText}>Create broadcast</Text>
    </Tap>
  );
}

/** The figures over the page; a phone or tablet also counts who is new. */
export function figuresOf({ data, period }: RetentionController) {
  const kept = (day: number) => rated(data.rates?.kept.find((k) => k.day === day)?.pct, '%');
  return {
    days: [1, 7, 30, 90].map((day) => ({ label: `D${day}`, value: kept(day), grows: false })),
    churn: { label: churnName(period), value: rated(data.rates?.churn, '%'), grows: false },
    back: { label: 'Resurrected', value: num(data.returned), grows: false },
    fresh: { label: 'New users', value: num(data.new), grows: false },
    net: { label: 'Net growth', value: netText(data.net), grows: data.net > 0 },
  };
}

export function KpiStrip({ r }: Props) {
  const f = figuresOf(r);
  return (
    <Card style={s.strip}>
      {[...f.days, f.churn, f.back, f.net].map((t, i) => (
        <View key={t.label} style={s.kpi} accessible accessibilityLabel={`${t.label}: ${t.value}`}>
          {i > 0 ? <View style={s.kpiRule} /> : null}
          <View>
            <Text style={s.kpiLabel}>{t.label}</Text>
            <Text style={[s.kpiValue, t.grows && s.good]}>{t.value}</Text>
          </View>
        </View>
      ))}
    </Card>
  );
}

const SIZES: readonly { key: By; label: string }[] = [
  { key: 'week', label: 'Weekly' },
  { key: 'month', label: 'Monthly' },
];

export function CutRow({ r }: Props) {
  const { cut, narrow, data } = r;
  const range = cohortRange(data.rates?.cohorts ?? []);
  const basis = BASES[cut.basis].label;
  return (
    <View style={s.cuts}>
      <View style={s.when}>
        <Text style={s.cutLabel}>{basis}</Text>
        <PickMenu label={`${basis}: ${range}`} picks={cohortPicks(cut.by)} chosen={[cut.basis, cut.span]} onPick={(k) => narrow(cohortPick(k))}>
          <View style={s.select}>
            <Icon name="calendar" size={18} color={Maple.navy} />
            <Text style={[s.selectText, s.range]} numberOfLines={1}>
              {range}
            </Text>
            <Icon name="chevronDown" size={16} color={Maple.navy} />
          </View>
        </PickMenu>
      </View>
      <View style={s.sizes} accessibilityRole="radiogroup" accessibilityLabel="Group people by">
        {SIZES.map((x) => {
          const on = cut.by === x.key;
          return (
            <Tap key={x.key} role="radio" label={x.label} selected={on} onPress={() => narrow({ by: x.key })} style={[s.sizeTap, on && s.sizeOn]} hoverStyle={s.fade}>
              <Text style={[s.sizeText, on && s.sizeTextOn]}>{x.label}</Text>
            </Tap>
          );
        })}
      </View>
      <View style={s.cutRule} />
      {cutFilters(data.countries).map((f) => {
        const chosen = f.options.find((o) => o.key === cut[f.key])?.label ?? f.all;
        return (
          <View key={f.key} style={s.cut}>
            <Text style={s.cutLabel}>{f.label}</Text>
            <PickMenu label={`${f.label}: ${chosen}`} picks={[{ key: '', label: f.all }, ...f.options]} chosen={cut[f.key]} onPick={(k) => narrow({ [f.key]: k })}>
              <View style={s.select}>
                <Text style={s.selectText} numberOfLines={1}>
                  {chosen}
                </Text>
                <Icon name="chevronDown" size={16} color={Maple.navy} />
              </View>
            </PickMenu>
          </View>
        );
      })}
    </View>
  );
}

export function CurvesCard({ r }: Props) {
  const curves = r.data.rates?.curves;
  return (
    <Card style={[s.card, s.curves]}>
      <Text style={s.title}>Retention Curves</Text>
      <Text style={s.sub}>Cumulative share of users who remain active over time.</Text>
      {curves ? (
        <>
          <CurveChart curves={curves} height={292} desk />
          <View style={s.legend}>
            {curves.map((c) => (
              <View key={c.key} style={s.legendItem}>
                <CurveMark color={CURVES[c.key].color} />
                <Text style={s.legendText}>{`${CURVES[c.key].label} (n = ${num(c.people)})`}</Text>
              </View>
            ))}
          </View>
        </>
      ) : (
        <Text style={s.none}>{NOT_YET}</Text>
      )}
    </Card>
  );
}

function RateHead({ title, sub, value, change }: { title: string; sub: string; value: string; change: string }) {
  return (
    <View style={s.rateHead}>
      <View style={s.fill}>
        <Text style={s.title}>{title}</Text>
        <Text style={s.sub}>{sub}</Text>
      </View>
      <View style={s.rate}>
        <Text style={s.rateValue}>{value}</Text>
        {change ? <Text style={[s.rateChange, change.startsWith('−') && s.fell]}>{`(${change})`}</Text> : null}
      </View>
    </View>
  );
}

export function TrialCard({ r }: Props) {
  const trial = r.data.rates?.trial;
  return (
    <Card style={[s.card, s.lower]}>
      <RateHead title="Trial Conversion" sub="Share of trial users who pay within 14 days of their free month ending, by signup date." value={rated(trial?.value, '%')} change={points(trial?.change ?? null)} />
      {trial?.points.length ? <TrialChart points={trial.points} height={164} /> : <Text style={s.none}>{trial ? 'Nobody’s free month ended in this period.' : NOT_YET}</Text>}
    </Card>
  );
}

export function RenewalCard({ r }: Props) {
  const renewal = r.data.rates?.renewal;
  return (
    <Card style={[s.card, s.lower, s.renewal]}>
      <RateHead title="School Term Renewal" sub="Share of eligible school users who renewed for the next term." value={rated(renewal?.value, '%')} change={points(renewal?.change ?? null)} />
      {renewal?.terms.length ? <TermChart terms={renewal.terms} height={164} /> : <Text style={s.none}>{renewal ? 'No school people among those the filters show.' : NOT_YET}</Text>}
    </Card>
  );
}

/** How many of the reasons are drawn in green before the amber ones. */
const GREEN = 2;

export function ChurnCard({ r }: Props) {
  const reasons = r.data.rates && knownReasons(r.data.rates.reasons);
  const words = WINDOWS.find((w) => w.key === r.period)!.words;
  return (
    <Card style={[s.card, s.lower, s.churn]}>
      <Text style={s.title}>Churn Diagnostics</Text>
      <Text style={s.sub}>{`Top reasons among users who churned in the last ${words}.`}</Text>
      <View style={s.reasons}>
        {(reasons ?? []).map((x, i) => (
          <View key={x.key} style={s.reason} accessible accessibilityLabel={`${REASONS[x.key].label}: ${rated(x.pct, '%')}, ${num(x.people)} people`}>
            <Text style={s.reasonName}>{REASONS[x.key].label}</Text>
            <View style={s.track}>
              <View style={[s.bar, { width: `${x.pct ?? 0}%`, backgroundColor: i < GREEN ? Growth.tealDeep : Growth.independent }]} />
            </View>
            <Text style={s.reasonValue}>{`${rated(x.pct, '%')} (${num(x.people)})`}</Text>
          </View>
        ))}
        {reasons?.length ? null : <Text style={s.none}>{reasons ? 'Nobody the filters show left in this period.' : NOT_YET}</Text>}
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  fade: { opacity: 0.7 },
  good: { color: Growth.tealText },
  fell: { color: Growth.amberText },
  broadcast: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, height: 42, paddingHorizontal: 20, borderRadius: Radii.control, backgroundColor: Maple.blue },
  broadcastHover: { backgroundColor: Maple.blueHover },
  broadcastText: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: Maple.white },
  strip: { flexDirection: 'row', padding: 0, paddingHorizontal: 22, paddingTop: 12, paddingBottom: 13, borderRadius: Radii.card },
  kpi: { flex: 1, flexDirection: 'row' },
  kpiRule: { width: 1, marginRight: 26, marginVertical: 3, backgroundColor: Maple.borderStrong },
  kpiLabel: { fontSize: 14.6, lineHeight: 20, color: Maple.navy },
  kpiValue: { fontSize: 30, lineHeight: 39, fontWeight: '700', letterSpacing: -0.5, color: Maple.navy },
  cuts: { flexDirection: 'row', alignItems: 'flex-end', gap: 19 },
  when: { width: 268, gap: 4 },
  cut: { flex: 1, minWidth: 0, gap: 4 },
  cutLabel: { fontSize: 13.6, lineHeight: 19, fontWeight: '600', color: Maple.navy },
  cutRule: { width: 1, height: 42, backgroundColor: Maple.borderStrong },
  select: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, height: 35, paddingHorizontal: 13, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  selectText: { flex: 1, fontSize: 13.8, lineHeight: 19, color: Maple.navy },
  range: { paddingLeft: 5 },
  sizes: { flexDirection: 'row', height: 35, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, overflow: 'hidden' },
  sizeTap: { width: 93, alignItems: 'center', justifyContent: 'center' },
  sizeOn: { backgroundColor: Maple.blue },
  sizeText: { fontSize: 13.8, lineHeight: 19, color: Maple.navy },
  sizeTextOn: { fontWeight: '600', color: Maple.white },
  card: { padding: 0, paddingHorizontal: 16, paddingTop: 9, paddingBottom: 12, borderRadius: Radii.card },
  title: { fontSize: 18.5, lineHeight: 26, fontWeight: '700', letterSpacing: -0.2, color: Maple.navy },
  sub: { fontSize: 13.6, lineHeight: 19, color: Maple.body },
  none: { fontSize: 13, lineHeight: 19, color: Maple.secondary, paddingVertical: Space.md },
  curves: { flex: 1, minWidth: 0, paddingHorizontal: 20 },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 30, paddingTop: 9 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendText: { fontSize: 13.4, lineHeight: 18, color: Maple.navy },
  lower: { flex: 1, minWidth: 0 },
  renewal: { flex: 0.95 },
  churn: { flex: 1.1 },
  rateHead: { flexDirection: 'row', gap: Space.md, paddingBottom: 6 },
  rate: { alignItems: 'flex-end' },
  rateValue: { fontSize: 25, lineHeight: 30, fontWeight: '700', letterSpacing: -0.4, color: Growth.tealText },
  rateChange: { fontSize: 14.6, lineHeight: 20, fontWeight: '500', color: Growth.tealText },
  reasons: { gap: 17, paddingTop: 30 },
  reason: { flexDirection: 'row', alignItems: 'center', minHeight: 21 },
  reasonName: { width: 144, fontSize: 13.4, lineHeight: 18, color: Maple.navy },
  track: { flex: 1, height: 20, borderRadius: 3, backgroundColor: Growth.chip, overflow: 'hidden' },
  bar: { height: 20 },
  reasonValue: { width: 96, textAlign: 'right', fontSize: 13.4, lineHeight: 18, fontWeight: '500', color: Maple.navy },
});
