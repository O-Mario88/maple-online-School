/** The Engagement page's cards on a computer (Edwin's desktop reference). */
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Growth, Maple, Radii, Space } from '@/constants/maple';
import { Card } from '@/features/portal/PortalParts';
import { HIDDEN } from '@/lib/hidden';
import type { IconName } from '@/lib/icons';

import { BANDS, busiest, deskLabels, moved, periodWords, PRODUCTS, rated, segmentFilters, signed, undivided } from './engagement';
import { LINES, MasteryChart, Sparkline, TrendChart } from './EngagementCharts';
import type { EngagementController } from './engagementController';
import { PickMenu } from './PickMenu';
import { num } from './usersGrowth';

type Props = { e: EngagementController };

export function KpiRow({ e }: Props) {
  const { data } = e;
  const r = data.rates;
  const tiles: { icon: IconName; label: string; value: string }[] = [
    { icon: 'user', label: 'DAU', value: num(data.daily) },
    { icon: 'people', label: 'WAU', value: num(data.weekly) },
    { icon: 'people', label: 'MAU', value: num(data.monthly) },
    { icon: 'target', label: 'Stickiness', value: rated(r?.stickiness, '%') },
    { icon: 'book', label: 'Study time', value: rated(r?.study_minutes, ' min') },
    { icon: 'calendar', label: 'Active days', value: rated(r?.active_days) },
    { icon: 'live', label: 'Live attendance', value: rated(r?.live_attendance, '%') },
  ];
  return (
    <View style={s.row}>
      {tiles.map((t) => (
        <Card key={t.label} style={s.kpi}>
          <View style={s.kpiBody} accessible accessibilityLabel={`${t.label}: ${t.value}`}>
            <View style={s.kpiTop}>
              <Icon name={t.icon} size={21} color={Maple.navy} />
              <Text style={s.kpiLabel}>{t.label}</Text>
            </View>
            <Text style={s.kpiValue}>{t.value}</Text>
          </View>
        </Card>
      ))}
    </View>
  );
}

export function FilterRow({ e }: Props) {
  return (
    <View style={s.filters}>
      {segmentFilters(e.data.choices).map((f) => {
        const chosen = f.options.find((o) => o.key === e.segment[f.key])?.label ?? f.all;
        return (
          <View key={f.key} style={s.filter}>
            <Text style={s.filterLabel}>{f.label}</Text>
            <PickMenu label={`${f.label}: ${chosen}`} picks={[{ key: '', label: f.all }, ...f.options]} chosen={e.segment[f.key]} onPick={(k) => e.narrow({ [f.key]: k })}>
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

export function TrendCard({ e }: Props) {
  const { trend } = e.data;
  return (
    <Card style={[s.card, s.trend]}>
      <Text style={s.title}>{`Activity trend (${periodWords(e.period)})`}</Text>
      <TrendChart key={`${trend[0].day}-${trend.length}`} trend={trend} labels={deskLabels(trend)} height={196} desk opens={busiest(trend)} />
      <View style={s.legend}>
        {[...LINES].reverse().map((l) => (
          <View key={l.key} style={s.legendItem}>
            <View style={[s.dot, { backgroundColor: l.color }]} />
            <Text style={s.legendText}>{l.label}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

const NOT_YET = 'This can’t be worked out just now.';
const SHARE_TICKS = 5;
/** The bars' scale: half of everyone, or everyone when a band holds more. */
const shareTop = (shares: readonly number[]) => (Math.max(0, ...shares) > 50 ? 100 : 50);

export function FrequencyCard({ e }: Props) {
  const bands = e.data.rates?.frequency ?? [];
  const top = shareTop(bands.map((b) => b.pct ?? 0));
  if (!e.data.rates) {
    return (
      <Card style={[s.card, s.frequency]}>
        <Text style={s.title}>Weekly frequency distribution</Text>
        <Text style={s.small}>{NOT_YET}</Text>
      </Card>
    );
  }
  return (
    <Card style={[s.card, s.frequency]}>
      <Text style={s.title}>Weekly frequency distribution</Text>
      <View style={s.bands}>
        <View style={s.bandAxis} />
        {bands.map((b, i) => (
          <View key={b.key} style={s.band} accessible accessibilityLabel={`${BANDS[b.key]} active: ${rated(b.pct, '%')} of people`}>
            <Text style={s.bandLabel}>{BANDS[b.key]}</Text>
            <View style={s.bandTrack}>
              <LinearGradient
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                colors={i === bands.length - 1 ? [Growth.daily, Growth.amberBar] : [Growth.monthly, Growth.monthly]}
                style={[s.bandBar, { width: `${((b.pct ?? 0) / top) * 100}%`, opacity: i === 0 ? 0.85 : 1 }]}
              />
              <Text style={s.bandText}>{rated(b.pct, '%')}</Text>
            </View>
          </View>
        ))}
      </View>
      <View style={s.shareAxis} {...HIDDEN}>
        {Array.from({ length: SHARE_TICKS + 1 }, (_, i) => (
          <View key={i} style={[s.shareTick, { left: `${(i / SHARE_TICKS) * 100}%` }]}>
            <View style={s.shareMark} />
            <Text style={s.shareText}>{`${(top / SHARE_TICKS) * i}%`}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

export function ProductCard({ e }: Props) {
  const { products, rates, days } = e.data;
  return (
    <Card style={[s.card, s.products]}>
      <Text style={s.title}>Product usage</Text>
      <View>
        <View style={[s.line, s.head]}>
          <Text style={[s.th, s.name]}>Product</Text>
          <Text style={[s.th, s.users]}>Users</Text>
          <Text style={[s.th, s.rate]}>Usage rate</Text>
          <Text style={[s.th, s.time]}>{'Avg. time /\nactive user'}</Text>
          <Text style={[s.th, s.visits]}>{'Sessions /\nuser'}</Text>
          <Text style={[s.th, s.spark]}>{`Trend (${days}d)`}</Text>
        </View>
        {products.map((p, i) => {
          const r = rates?.products[i];
          return (
            <View key={p.key} style={[s.line, s.product]}>
              <Icon name={PRODUCTS[p.key].icon} size={20} color={Maple.navy} />
              <Text style={[s.td, s.productName]}>{PRODUCTS[p.key].label}</Text>
              <Text style={[s.td, s.users]}>{num(p.users)}</Text>
              <Text style={[s.td, s.rate]}>{rated(r?.usage_rate, '%')}</Text>
              <Text style={[s.td, s.time]}>{rated(r?.minutes, ' min')}</Text>
              <Text style={[s.td, s.visits]}>{rated(r?.visits)}</Text>
              <View style={[s.spark, s.sparkRow]}>
                <Sparkline id={p.key} daily={p.daily} />
                <Text style={[s.td, s.change, (r?.change ?? 0) < 0 && s.down]}>{signed(r?.change)}</Text>
              </View>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

export function MasteryCard({ e }: Props) {
  const { rates, days } = e.data;
  return (
    <Card style={[s.card, s.mastery]}>
      <Text style={s.title}>Engagement vs. assessment mastery</Text>
      {rates ? <MasteryChart mastery={rates.mastery} days={days} height={238} desk /> : <Text style={s.small}>{NOT_YET}</Text>}
    </Card>
  );
}

function Moved({ change }: { change: ReturnType<typeof moved> }) {
  if (!change) return <Text style={s.small}>No earlier figure</Text>;
  const color = change.better ? Growth.mintDot : Growth.amberText;
  return (
    <View style={s.moved}>
      <Svg width={11} height={9} {...HIDDEN}>
        <Polygon points={change.up ? '5.5,0 11,9 0,9' : '0,0 11,0 5.5,9'} fill={color} />
      </Svg>
      <Text style={[s.movedText, { color }]}>{change.text}</Text>
    </View>
  );
}

export function StaffCard({ e }: Props) {
  const r = e.data.rates;
  const figure = (label: string, value: string, change: ReturnType<typeof moved>) => (
    <View style={s.figure}>
      <Text style={s.figureLabel}>{label}</Text>
      <Text style={s.figureValue}>{value}</Text>
      <Moved change={change} />
    </View>
  );
  const who = (icon: IconName, label: string) => (
    <View style={s.who}>
      <Icon name={icon} size={20} color={Maple.navy} />
      <Text style={s.whoText}>{label}</Text>
    </View>
  );
  return (
    <Card style={[s.card, s.staff]}>
      <View style={s.staffHead}>
        <Text style={s.title}>{`Teacher & Parent activity (${periodWords(e.period)})`}</Text>
        {undivided(e.segment) ? <Text style={s.small}>By region and institution only</Text> : null}
      </View>
      <View style={s.staffRow}>
        {who('user', 'Teacher activity')}
        {figure('Grading\nturnaround', rated(r?.grading_hours.value, ' hrs'), moved(r?.grading_hours, '%', true))}
        <View style={s.rule} />
        {figure('Lessons\nhosted', num(e.data.lessons), moved(r?.lessons, '%'))}
        <View style={s.rule} />
        {who('people', 'Parent activity')}
        {figure('Digest\nopens', rated(r?.digest_opens.value, '%'), moved(r?.digest_opens, ' pp'))}
        <View style={s.rule} />
        {figure('Replies\n(to teachers)', num(e.data.replies), moved(r?.replies, '%'))}
      </View>
    </Card>
  );
}

export function ExportCard({ onExport }: { onExport: () => void }) {
  return (
    <Card style={[s.card, s.export]}>
      <Text style={s.title}>Aggregated export</Text>
      <Text style={s.exportText}>Export aggregated engagement, usage, and activity data (no individual records).</Text>
      <Tap label="Export aggregated data" onPress={onExport} style={s.exportTap} hoverStyle={s.exportHover}>
        <Icon name="download" size={18} color={Maple.white} />
        <Text style={s.exportLabel}>Export aggregated data</Text>
      </Tap>
    </Card>
  );
}

const BAND_LABEL = 78;
const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  kpi: { flex: 1, minWidth: 0, minHeight: 78, padding: 0, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.card },
  kpiBody: { alignItems: 'center', gap: 4 },
  kpiTop: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  kpiLabel: { fontSize: 14, lineHeight: 20, color: Maple.navy },
  kpiValue: { fontSize: 25, lineHeight: 31, fontWeight: '700', letterSpacing: -0.4, color: Maple.navy },
  filters: { flexDirection: 'row', justifyContent: 'space-between', gap: Space.md, paddingHorizontal: 14 },
  filter: { flex: 1, maxWidth: 190, gap: 3 },
  filterLabel: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: Maple.navy },
  select: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, height: 32, paddingHorizontal: 11, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  selectText: { flex: 1, fontSize: 13.5, lineHeight: 18, color: Maple.navy },
  card: { padding: 0, paddingHorizontal: 15, paddingTop: 8, paddingBottom: 12, borderRadius: Radii.card },
  title: { fontSize: 17, lineHeight: 24, fontWeight: '700', letterSpacing: -0.2, color: Maple.navy },
  small: { fontSize: 12, lineHeight: 17, color: Maple.secondary },
  trend: { flex: 1.92, gap: Space.sm, overflow: 'visible', zIndex: 1 },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 26 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendText: { fontSize: 11.8, lineHeight: 17, color: Maple.navy },
  dot: { width: 11, height: 11, borderRadius: 6 },
  frequency: { flex: 1, paddingLeft: 18 },
  bands: { gap: 13, paddingTop: 20, paddingBottom: 14, marginTop: 10 },
  bandAxis: { position: 'absolute', top: 0, bottom: 0, left: BAND_LABEL, width: 1, backgroundColor: Maple.borderStrong },
  band: { flexDirection: 'row', alignItems: 'center', height: 24 },
  bandLabel: { width: BAND_LABEL, paddingRight: 12, textAlign: 'right', fontSize: 13.4, lineHeight: 18, color: Maple.navy },
  bandTrack: { flex: 1, marginRight: 32, flexDirection: 'row', alignItems: 'center', gap: 10 },
  bandBar: { height: 24, borderTopRightRadius: 3, borderBottomRightRadius: 3 },
  bandText: { fontSize: 14, lineHeight: 19, fontWeight: '600', color: Maple.navy },
  shareAxis: { height: 28, marginLeft: BAND_LABEL, marginRight: 32, borderTopWidth: 1, borderTopColor: Maple.borderStrong },
  shareTick: { position: 'absolute', top: 0, width: 44, marginLeft: -22, alignItems: 'center' },
  shareMark: { width: 1, height: 5, backgroundColor: Maple.borderStrong },
  shareText: { fontSize: 12.6, lineHeight: 20, color: Maple.navy },
  products: { flex: 1.43, gap: 6 },
  line: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 7 },
  head: { minHeight: 35, borderRadius: 3, backgroundColor: Maple.canvas },
  product: { minHeight: 36, gap: 0, borderBottomWidth: 1, borderBottomColor: Maple.border },
  th: { fontSize: 12.6, lineHeight: 15, fontWeight: '500', color: Maple.navy },
  td: { fontSize: 13, lineHeight: 18, color: Maple.navy },
  name: { flex: 1 },
  productName: { flex: 1, paddingLeft: 12, paddingRight: 8 },
  users: { width: 72 },
  rate: { width: 82 },
  time: { width: 86 },
  visits: { width: 72 },
  spark: { width: 172 },
  sparkRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  change: { fontWeight: '500', color: Growth.mintDot },
  down: { color: Growth.amberText },
  mastery: { flex: 1, gap: 4 },
  staff: { flex: 2.38, gap: Space.sm },
  staffHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm },
  staffRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', paddingLeft: 7, paddingRight: Space.md },
  who: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 32, marginTop: 6, paddingHorizontal: 11, borderRadius: Radii.control, backgroundColor: Growth.mint },
  whoText: { fontSize: 13.4, lineHeight: 18, fontWeight: '500', color: Maple.navy },
  figure: { minWidth: 90 },
  figureLabel: { fontSize: 12.6, lineHeight: 16, color: Maple.navy },
  figureValue: { fontSize: 21, lineHeight: 29, fontWeight: '700', letterSpacing: -0.2, color: Maple.navy },
  moved: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  movedText: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  rule: { width: 1, height: 74, backgroundColor: Maple.border },
  export: { flex: 1, gap: 9, paddingLeft: 17 },
  exportText: { fontSize: 12.6, lineHeight: 18, color: Maple.body },
  exportTap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'center', gap: Space.xs, height: 36, width: 226, borderRadius: Radii.control, backgroundColor: Maple.blue },
  exportHover: { backgroundColor: Maple.blueHover },
  exportLabel: { fontSize: 13.6, lineHeight: 18, fontWeight: '600', color: Maple.white },
});
