/** The Retention page's cards on a phone or tablet (Edwin's two references). */
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Growth, Maple, Radii, Space } from '@/constants/maple';
import { Card } from '@/features/portal/PortalParts';

import { rated } from './engagement';
import { PickMenu } from './PickMenu';
import { BASES, type By, cohortPick, cohortPicks, cutFilters, knownReasons, PHONE_CUTS, points, REASONS } from './retention';
import { createBroadcast, figuresOf } from './RetentionCards';
import { CurveChart } from './RetentionCharts';
import type { RetentionController } from './retentionController';
import { num } from './usersGrowth';

type Props = { r: RetentionController };

const NOT_YET = 'This can’t be worked out just now.';

export function PhoneFigures({ r, phone }: Props & { phone: boolean }) {
  const f = figuresOf(r);
  const tiles = [...f.days.map((d) => ({ ...d, label: `${d.label} retention` })), f.churn, f.back, f.fresh, f.net];
  const columns = phone ? 2 : 4;
  return (
    <Card style={s.grid}>
      {tiles.map((t, i) => (
        <View key={t.label} style={[s.tile, phone && s.tilePhone, i % columns > 0 && s.left, i >= columns && s.line]} accessible accessibilityLabel={`${t.label}: ${t.value}`}>
          <Text style={[s.tileLabel, phone && s.tileLabelPhone]}>{t.label}</Text>
          <Text style={[s.tileValue, phone && s.tileValuePhone, t.grows && s.good]}>{t.value}</Text>
        </View>
      ))}
    </Card>
  );
}

function Chip({ text, on }: { text: string; on: boolean }) {
  return (
    <View style={[s.chip, on && s.chipOn]}>
      <Text style={s.chipText}>{text}</Text>
      <Icon name="chevronDown" size={12} color={Maple.navy} />
    </View>
  );
}

const SIZES: Readonly<Record<By, string>> = { week: 'Weekly', month: 'Monthly' };

export function CutChips({ r }: Props) {
  const { cut, narrow, data } = r;
  return (
    <View style={s.chips}>
      <PickMenu label={`Group people by: ${SIZES[cut.by]}`} picks={Object.entries(SIZES).map(([key, label]) => ({ key, label }))} chosen={cut.by} onPick={(k) => narrow({ by: k as By })}>
        <Chip text={SIZES[cut.by]} on={false} />
      </PickMenu>
      <PickMenu label={`Counted from: ${BASES[cut.basis].label}`} picks={cohortPicks(cut.by)} chosen={[cut.basis, cut.span]} onPick={(k) => narrow(cohortPick(k))}>
        <Chip text={BASES[cut.basis].label} on={cut.basis !== 'signup'} />
      </PickMenu>
      {cutFilters(data.countries)
        .filter((f) => PHONE_CUTS.includes(f.key))
        .map((f) => {
          const chosen = f.options.find((o) => o.key === cut[f.key])?.label;
          return (
            <PickMenu key={f.key} label={`${f.label}: ${chosen ?? f.all}`} picks={[{ key: '', label: f.all }, ...f.options]} chosen={cut[f.key]} onPick={(k) => narrow({ [f.key]: k })}>
              <Chip text={chosen ?? f.label} on={chosen !== undefined} />
            </PickMenu>
          );
        })}
    </View>
  );
}

export function PhoneCurves({ r }: Props) {
  const curves = r.data.rates?.curves;
  return (
    <Card style={s.card}>
      <Text style={s.title}>Retention curves</Text>
      {curves ? <CurveChart curves={curves} height={172} desk={false} /> : <Text style={s.small}>{NOT_YET}</Text>}
      <View style={s.keys}>
        <View style={[s.key, s.keySchool]}>
          <Text style={[s.keyText, s.school]}>School</Text>
        </View>
        <View style={s.key}>
          <Text style={[s.keyText, s.independent]}>Independent</Text>
        </View>
      </View>
    </Card>
  );
}

function Bar({ name, note, pct, said, amber, first }: { name: string; note?: string; pct: number | null; said: string; amber: boolean; first: boolean }) {
  return (
    <View style={[s.bar, !first && s.line]} accessible accessibilityLabel={said}>
      <View style={s.fill}>
        <Text style={s.strong}>{name}</Text>
        {note ? <Text style={s.small}>{note}</Text> : null}
        <View style={s.track}>
          <LinearGradient start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} colors={amber ? [Growth.amberBar, Growth.amberBar] : [Growth.tealDeep, Growth.tealEnd]} style={[s.trackFill, { width: `${pct ?? 0}%` }]} />
        </View>
      </View>
      <Text style={[s.strong, s.barValue]}>{rated(pct, '%')}</Text>
    </View>
  );
}

export function PhoneRenewal({ r }: Props) {
  const { trial, renewal } = r.data.rates ?? {};
  const rows = [
    { name: 'Trial conversion', of: trial, amber: false },
    { name: 'Term renewal', of: renewal, amber: true },
  ];
  return (
    <Card style={s.card}>
      <Text style={s.title}>Trial & school renewal</Text>
      {rows.map((x, i) => {
        const note = points(x.of?.change ?? null);
        return <Bar key={x.name} name={x.name} note={note} pct={x.of?.value ?? null} said={`${x.name}: ${rated(x.of?.value, '%')}${note ? `, ${note}` : ''}`} amber={x.amber} first={i === 0} />;
      })}
    </Card>
  );
}

export function PhoneChurn({ r }: Props) {
  const reasons = r.data.rates && knownReasons(r.data.rates.reasons);
  return (
    <Card style={s.card}>
      <Text style={s.title}>Churn diagnostics</Text>
      {(reasons ?? []).map((x, i) => (
        <Bar key={x.key} name={REASONS[x.key].phone} pct={x.pct} said={`${REASONS[x.key].phone}: ${rated(x.pct, '%')}, ${num(x.people)} people`} amber={x.key === 'assignment'} first={i === 0} />
      ))}
      {reasons?.length ? null : <Text style={s.small}>{reasons ? 'Nobody the filters show left in this period.' : NOT_YET}</Text>}
      <Tap label="Create broadcast" onPress={createBroadcast} style={s.broadcast} hoverStyle={s.broadcastHover}>
        <Text style={s.broadcastText}>Create broadcast</Text>
      </Tap>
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
  title: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: Maple.navy, paddingBottom: Space.sm },
  keys: { flexDirection: 'row', gap: 10, paddingTop: 2 },
  key: { height: 25, justifyContent: 'center', paddingHorizontal: 7, borderRadius: 6 },
  keySchool: { backgroundColor: Growth.mint },
  keyText: { fontSize: 13, lineHeight: 17, fontWeight: '700' },
  school: { color: Growth.mintText },
  independent: { color: Growth.weekly },
  bar: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingVertical: 11 },
  barValue: { minWidth: 34, textAlign: 'right' },
  track: { height: 8, marginTop: 8, borderRadius: 4, backgroundColor: Growth.track, overflow: 'hidden' },
  trackFill: { height: 8, borderRadius: 4 },
  broadcast: { alignSelf: 'flex-start', height: 34, justifyContent: 'center', marginTop: 4, paddingHorizontal: 10, borderRadius: Radii.control, backgroundColor: Maple.blue },
  broadcastHover: { backgroundColor: Maple.blueHover },
  broadcastText: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: Maple.white },
});
