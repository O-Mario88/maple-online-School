/** The Engagement page's cards on a phone or tablet (Edwin's two references). */
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Growth, Maple, Radii, Space } from '@/constants/maple';
import { Card } from '@/features/portal/PortalParts';

import { BANDS, PHONE_FILTERS, phoneLabels, PRODUCTS, rated, segmentFilters, signed, undivided } from './engagement';
import { MasteryChart, TrendChart } from './EngagementCharts';
import type { EngagementController } from './engagementController';
import { PickMenu } from './PickMenu';
import { num } from './usersGrowth';

type Props = { e: EngagementController };

export function FigureGrid({ e, phone }: Props & { phone: boolean }) {
  const { data } = e;
  const r = data.rates;
  const columns = phone ? 2 : 4;
  const tiles = [
    { label: 'DAU', value: num(data.daily) },
    { label: 'WAU', value: num(data.weekly) },
    { label: 'MAU', value: num(data.monthly) },
    { label: 'Stickiness', value: rated(r?.stickiness, '%') },
    { label: 'Study time', value: rated(r?.study_minutes, ' min') },
    { label: 'Active days', value: rated(r?.active_days, ' / wk') },
    { label: 'Live attendance', value: rated(r?.live_attendance, '%') },
    { label: 'Digest opens', value: rated(r?.digest_opens.value, '%'), good: true },
  ];
  return (
    <Card style={s.grid}>
      {tiles.map((t, i) => (
        <View key={t.label} style={[s.tile, phone && s.tilePhone, i % columns > 0 && s.left, i >= columns && s.line]} accessible accessibilityLabel={`${t.label}: ${t.value}`}>
          <Text style={[s.tileLabel, phone && s.tileLabelPhone]}>{t.label}</Text>
          <Text style={[s.tileValue, phone && s.tileValuePhone, t.good && s.good]}>{t.value}</Text>
        </View>
      ))}
    </Card>
  );
}

export function FilterChips({ e }: Props) {
  return (
    <View style={s.chips}>
      {segmentFilters(e.data.choices)
        .filter((f) => PHONE_FILTERS.includes(f.key))
        .map((f) => {
          const chosen = f.options.find((o) => o.key === e.segment[f.key])?.label;
          return (
            <PickMenu key={f.key} label={`${f.label}: ${chosen ?? f.all}`} picks={[{ key: '', label: f.all }, ...f.options]} chosen={e.segment[f.key]} onPick={(k) => e.narrow({ [f.key]: k })}>
              <View style={[s.chip, chosen ? s.chipOn : null]}>
                <Text style={s.chipText}>{chosen ?? f.label}</Text>
                <Icon name="chevronDown" size={12} color={Maple.navy} />
              </View>
            </PickMenu>
          );
        })}
    </View>
  );
}

export function PhoneTrend({ e }: Props) {
  const { trend } = e.data;
  return (
    <Card style={s.card}>
      <Text style={s.title}>Activity trend</Text>
      <TrendChart key={`${trend[0].day}-${trend.length}`} trend={trend} labels={phoneLabels(trend)} height={172} desk={false} />
      <View style={s.keys}>
        <View style={[s.key, s.keyMonthly]}>
          <Text style={[s.keyText, s.monthly]}>MAU</Text>
        </View>
        <View style={s.key}>
          <Text style={[s.keyText, s.weekly]}>WAU</Text>
        </View>
        <View style={[s.key, s.keyDaily]}>
          <Text style={[s.keyText, s.daily]}>DAU</Text>
        </View>
      </View>
    </Card>
  );
}

export function PhoneFrequency({ e }: Props) {
  return (
    <Card style={s.card}>
      <Text style={s.title}>Active days per week</Text>
      {e.data.rates ? null : <Text style={s.small}>This can’t be worked out just now.</Text>}
      {(e.data.rates?.frequency ?? []).map((b, i) => (
        <View key={b.key} style={[s.band, i > 0 && s.line]} accessible accessibilityLabel={`${BANDS[b.key]} active: ${rated(b.pct, '%')} of people`}>
          <View style={s.fill}>
            <Text style={s.strong}>{BANDS[b.key]}</Text>
            <View style={s.track}>
              <LinearGradient start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} colors={b.key === '1-2' ? [Growth.amberBar, Growth.amberBar] : [Growth.tealDeep, Growth.tealEnd]} style={[s.trackFill, { width: `${Math.min(100, (b.pct ?? 0) * 2)}%` }]} />
            </View>
          </View>
          <Text style={[s.strong, s.bandValue]}>{rated(b.pct, '%')}</Text>
        </View>
      ))}
    </Card>
  );
}

export function PhoneProducts({ e }: Props) {
  const { products, rates } = e.data;
  return (
    <Card style={s.card}>
      <Text style={s.title}>Product usage</Text>
      <View>
        <View style={[s.row, s.head]}>
          <Text style={[s.th, s.fill]}>Activity</Text>
          <Text style={[s.th, s.cell]}>Users</Text>
          <Text style={[s.th, s.cell]}>Time</Text>
          <Text style={[s.th, s.cell]}>Trend</Text>
        </View>
        {products.map((p, i) => (
          <View key={p.key} style={[s.row, s.product]}>
            <Text style={[s.th, s.fill]}>{PRODUCTS[p.key].short}</Text>
            <Text style={[s.td, s.cell]}>{num(p.users)}</Text>
            <Text style={[s.td, s.cell]}>{rated(rates?.products[i]?.minutes, ' min')}</Text>
            <Text style={[s.td, s.cell]}>{signed(rates?.products[i]?.change)}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

export function PhoneMastery({ e }: Props) {
  const { rates, days } = e.data;
  return (
    <Card style={s.card}>
      <Text style={s.titleTight}>Engagement vs. mastery</Text>
      <Text style={s.small}>Assessment mastery (%)</Text>
      {rates ? <MasteryChart mastery={rates.mastery} days={days} height={200} desk={false} /> : null}
      <View style={s.foot}>
        <Text style={s.footText}>Study minutes</Text>
        <View style={s.effort}>
          <Text style={s.effortText}>High effort · low mastery</Text>
        </View>
      </View>
    </Card>
  );
}

export function PhoneStaff({ e }: Props) {
  const r = e.data.rates;
  const rows = [
    { label: 'Grading turnaround', value: rated(r?.grading_hours.value, ' hrs') },
    { label: 'Lessons hosted', value: num(e.data.lessons) },
    { label: 'Digest opens', value: rated(r?.digest_opens.value, '%') },
    { label: 'Parent replies', value: num(e.data.replies) },
  ];
  return (
    <Card style={s.card}>
      <Text style={s.title}>Teachers & parents</Text>
      {rows.map((x, i) => (
        <View key={x.label} style={[s.staff, i > 0 && s.line]}>
          <Text style={[s.strong, s.fill]}>{x.label}</Text>
          <Text style={s.strong}>{x.value}</Text>
        </View>
      ))}
      {undivided(e.segment) ? <Text style={s.small}>These follow the region only.</Text> : null}
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  line: { borderTopWidth: 1, borderTopColor: Maple.border },
  left: { borderLeftWidth: 1, borderLeftColor: Maple.border },
  small: { fontSize: 12.5, lineHeight: 18, color: Maple.secondary },
  strong: { fontSize: 14.5, lineHeight: 19, fontWeight: '700', color: Maple.navy },
  good: { color: Growth.tealText },
  grid: { flexDirection: 'row', flexWrap: 'wrap', padding: 0, borderRadius: Radii.card, overflow: 'hidden' },
  tile: { flexBasis: '25%', flexGrow: 1, paddingHorizontal: Space.md, paddingTop: 13, paddingBottom: 15 },
  tilePhone: { flexBasis: '50%', paddingHorizontal: Space.sm, paddingTop: 8, paddingBottom: 9 },
  tileLabel: { fontSize: 14.5, lineHeight: 20, color: Maple.secondary },
  tileLabelPhone: { fontSize: 12.5, lineHeight: 17 },
  tileValue: { fontSize: 24, lineHeight: 32, fontWeight: '700', letterSpacing: -0.4, color: Maple.navy },
  tileValuePhone: { fontSize: 19, lineHeight: 26 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 34, paddingHorizontal: 9, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  chipOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  chipText: { fontSize: 12.5, lineHeight: 18, fontWeight: '700', color: Maple.navy },
  card: { flexGrow: 1, padding: Space.md, borderRadius: Radii.card },
  title: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: Maple.navy, paddingBottom: Space.md },
  titleTight: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: Maple.navy, paddingBottom: 6 },
  keys: { flexDirection: 'row', gap: 10, paddingTop: 4 },
  key: { height: 24, justifyContent: 'center', paddingHorizontal: 7, borderRadius: 6 },
  keyMonthly: { backgroundColor: Growth.mint },
  keyDaily: { backgroundColor: Growth.amberTint },
  keyText: { fontSize: 12.5, lineHeight: 17, fontWeight: '700' },
  monthly: { color: Growth.mintText },
  weekly: { fontSize: 13.5, color: Growth.weekly },
  daily: { color: Growth.amberText },
  band: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingVertical: 11 },
  bandValue: { minWidth: 34, textAlign: 'right' },
  track: { height: 8, marginTop: 8, borderRadius: 4, backgroundColor: Growth.track, overflow: 'hidden' },
  trackFill: { height: 8, borderRadius: 4 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 36, paddingHorizontal: 3 },
  head: { backgroundColor: Maple.canvas },
  product: { borderTopWidth: 1, borderTopColor: Maple.border },
  th: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: Maple.navy },
  td: { fontSize: 13, lineHeight: 18, color: Maple.navy },
  cell: { width: '21%', textAlign: 'center' },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: Space.sm },
  footText: { fontSize: 13.5, lineHeight: 19, color: Maple.navy },
  effort: { minHeight: 24, justifyContent: 'center', paddingHorizontal: 8, borderRadius: 6, backgroundColor: Growth.amberTint },
  effortText: { fontSize: 12.5, lineHeight: 17, fontWeight: '700', color: Growth.amberText },
  staff: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingVertical: 11 },
});
