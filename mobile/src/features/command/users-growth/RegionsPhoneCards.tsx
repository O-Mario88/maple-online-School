/** The Regions page's cards on a phone or tablet (Edwin's two references). */
import { type Href, router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { Tap } from '@/components/ui';
import { Growth, Maple, Radii, Space } from '@/constants/maple';
import { Card } from '@/features/portal/PortalParts';

import { CELL_NAMES, demandRows, fell, growthText, leaders, ms, online, ratesOf, readiness, shortName, STAGE_NAMES } from './regions';
import { cellSaid, HealthPill, INTEGRATIONS, type OpensCell } from './RegionsCards';
import type { RegionsController } from './regionsController';
import { AdoptionMap } from './RegionsMap';
import { num } from './usersGrowth';

type Props = { r: RegionsController };

/** How much of the desktop map's top a card with its title above the map leaves off. */
const MAP_TOP = 20;

export function PhoneFigures({ r, phone }: Props & { phone: boolean }) {
  const { up, all } = online(r.data.cells);
  const tiles = [
    { label: 'Active countries', value: num(r.data.countries.length) },
    { label: 'Cells online', value: `${up} / ${all}` },
    { label: 'Diaspora', value: num(r.data.diaspora) },
    { label: 'Latency', value: ms(r.data.latency_ms) },
  ];
  const columns = phone ? 2 : tiles.length;
  return (
    <Card style={s.grid}>
      {tiles.map((t, i) => (
        <View key={t.label} style={[s.tile, phone && s.tilePhone, i % columns > 0 && s.left, i >= columns && s.line]} accessible accessibilityLabel={`${t.label}: ${t.value}`}>
          <Text style={[s.tileLabel, phone && s.tileLabelPhone]}>{t.label}</Text>
          <Text style={[s.tileValue, phone && s.tileValuePhone, t.label === 'Latency' && s.good]}>{t.value}</Text>
        </View>
      ))}
    </Card>
  );
}

export function PhoneMap({ r }: Props) {
  const best = r.data.rates?.fastest;
  return (
    <Card style={s.card}>
      <Text style={s.title}>Regional adoption</Text>
      <AdoptionMap data={r.data} crop={MAP_TOP} />
      <View style={s.fastest}>
        <Text style={s.fastestText}>Fastest growth</Text>
        <View style={s.fastestPill}>
          <Text style={s.fastestPillText}>{best ? `${shortName(best.code)} ${growthText(best.growth)}` : 'Not known yet'}</Text>
        </View>
      </View>
    </Card>
  );
}

const MARKET_COLUMNS = ['Market', 'Users', 'Schools', 'Growth'];

export function PhoneLeaders({ r, onOpen }: Props & { onOpen: (country?: string) => void }) {
  return (
    <Card style={s.card}>
      <Text style={s.title}>Country leaderboard</Text>
      <Head names={MARKET_COLUMNS} />
      {leaders(r.data).map((c) => {
        const growth = ratesOf(r.data, c.code)?.growth;
        const cells = [num(c.users), num(c.schools), growthText(growth)];
        return (
          <Tap key={c.code} label={`${shortName(c.code)}: ${cells.map((v, i) => `${MARKET_COLUMNS[i + 1]} ${v}`).join(', ')}. Open its districts`} onPress={() => onOpen(c.code)} style={[s.row, s.rule]} hoverStyle={s.hover}>
            <Text style={[s.strong, s.first]}>
              {shortName(c.code)}
            </Text>
            {cells.map((v, i) => (
              <Text key={MARKET_COLUMNS[i + 1]} style={[s.text, s.cell, i === 2 && fell(growth) && s.fell]}>
                {v}
              </Text>
            ))}
          </Tap>
        );
      })}
      <Tap label="District breakdown" onPress={() => onOpen()} style={s.breakdown} hoverStyle={s.hover}>
        <Text style={s.breakdownText}>District breakdown →</Text>
      </Tap>
    </Card>
  );
}

function Head({ names }: { names: readonly string[] }) {
  return (
    <View style={[s.row, s.head]}>
      {names.map((n, i) => (
        <Text key={n} style={[s.strong, i === 0 ? s.first : s.cell]} numberOfLines={1}>
          {n}
        </Text>
      ))}
    </View>
  );
}

export function PhoneCells({ r, onCell }: Props & OpensCell) {
  return (
    <Card style={s.card}>
      <Text style={s.title}>Regional cell health</Text>
      {r.data.cells.map((c, i) => (
        <Tap key={c.cell} label={cellSaid(c)} onPress={() => onCell({ cell: c.cell })} style={[s.health, i > 0 && s.line]} hoverStyle={s.hover}>
          <View style={s.fill}>
            <Text style={s.name}>{CELL_NAMES[c.cell].name}</Text>
            <Text style={s.small}>{ms(c.latency_ms)}</Text>
          </View>
          <HealthPill status={c.status} />
        </Tap>
      ))}
    </Card>
  );
}

const LAUNCH_COLUMNS = ['Country', 'Stage', 'Board', 'Payments'];

export function PhoneLaunches({ r }: Props) {
  return (
    <Card style={s.card}>
      <Text style={s.title}>Launch readiness</Text>
      <Head names={LAUNCH_COLUMNS} />
      {readiness(r.data).map((l) => {
        const cells = [STAGE_NAMES[l.stage], l.board || l.curriculum, l.payments ? 'Ready' : 'Not ready'];
        return (
          <Tap key={l.country} role="link" label={`${shortName(l.country)}: ${cells.map((v, i) => `${LAUNCH_COLUMNS[i + 1]} ${v}`).join(', ')}. Open Integrations`} onPress={() => router.push(INTEGRATIONS as Href)} style={[s.row, s.rule]} hoverStyle={s.hover}>
            <Text style={[s.strong, s.first]}>
              {shortName(l.country)}
            </Text>
            {cells.map((v, i) => (
              <Text key={LAUNCH_COLUMNS[i + 1]} style={[s.text, s.cell]} numberOfLines={1}>
                {v}
              </Text>
            ))}
          </Tap>
        );
      })}
    </Card>
  );
}

export function PhoneDemand({ r }: Props) {
  const rows = demandRows(r.data);
  return (
    <Card style={s.card}>
      <Text style={s.title}>Expansion demand</Text>
      {rows.map((x, i) => (
        <View key={x.curriculum} style={[s.wanted, i > 0 && s.line]} accessible accessibilityLabel={`${x.curriculum}: ${num(x.waiting)} waiting`}>
          <View style={s.fill}>
            <Text style={s.name}>{x.curriculum}</Text>
            <View style={s.track}>
              <LinearGradient start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} colors={i === 1 ? [Growth.amberBar, Growth.amberBar] : [Growth.tealDeep, Growth.tealEnd]} style={[s.bar, { width: `${x.pct}%` }]} />
            </View>
          </View>
          <Text style={[s.name, s.count]}>{num(x.waiting)}</Text>
        </View>
      ))}
      {rows.length ? null : <Text style={s.small}>Nobody has asked for another curriculum in six months.</Text>}
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  left: { borderLeftWidth: 1, borderLeftColor: Maple.border },
  line: { borderTopWidth: 1, borderTopColor: Maple.border },
  rule: { borderBottomWidth: 1, borderBottomColor: Maple.border },
  hover: { backgroundColor: Maple.blueSoft },
  good: { color: Growth.tealText },
  fell: { color: Growth.amberText },
  text: { fontSize: 13.5, lineHeight: 19, color: Maple.navy },
  strong: { fontSize: 13.5, lineHeight: 19, fontWeight: '700', color: Maple.navy },
  name: { fontSize: 14.5, lineHeight: 20, fontWeight: '700', color: Maple.navy },
  small: { fontSize: 12.5, lineHeight: 18, color: Maple.secondary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', padding: 0, borderRadius: Radii.card, overflow: 'hidden' },
  tile: { flexBasis: '25%', flexGrow: 1, paddingHorizontal: Space.md, paddingTop: 13, paddingBottom: 15 },
  tilePhone: { flexBasis: '50%', paddingHorizontal: Space.sm, paddingTop: 8, paddingBottom: 9 },
  tileLabel: { fontSize: 14.5, lineHeight: 20, color: Maple.secondary },
  tileLabelPhone: { fontSize: 12.5, lineHeight: 17 },
  tileValue: { fontSize: 24, lineHeight: 32, fontWeight: '700', letterSpacing: -0.4, color: Maple.navy },
  tileValuePhone: { fontSize: 19, lineHeight: 26 },
  card: { flexGrow: 1, padding: Space.md, borderRadius: Radii.card },
  title: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: Maple.navy, paddingBottom: Space.sm },
  fastest: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 11 },
  fastestText: { fontSize: 14.5, lineHeight: 20, fontWeight: '700', color: Maple.navy },
  fastestPill: { height: 25, justifyContent: 'center', paddingHorizontal: 7, borderRadius: 6, backgroundColor: Growth.mint },
  fastestPillText: { fontSize: 13, lineHeight: 17, fontWeight: '700', color: Growth.mintText },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 38, paddingHorizontal: 3 },
  head: { backgroundColor: Growth.head },
  first: { flex: 1.35, minWidth: 0 },
  cell: { flex: 1, textAlign: 'center' },
  breakdown: { alignSelf: 'flex-start', height: 36, justifyContent: 'center', marginTop: 6, paddingHorizontal: 10, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  breakdownText: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: Maple.navy },
  health: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: 12 },
  wanted: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingVertical: 11 },
  count: { minWidth: 44, textAlign: 'right' },
  track: { height: 8, marginTop: 6, borderRadius: 4, backgroundColor: Growth.track, overflow: 'hidden' },
  bar: { height: 8, borderRadius: 4 },
});
