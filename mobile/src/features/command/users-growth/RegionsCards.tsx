/** The Regions page's cards on a computer (Edwin's desktop reference). */
import { type Href, router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Growth, Maple, Radii, Space } from '@/constants/maple';
import { CountryFlag } from '@/features/learner/exams/directory/CountryFlag';
import { Card } from '@/features/portal/PortalParts';
import type { IconName } from '@/lib/icons';

import { rated } from './engagement';
import { BARS, barsLit, BOARDS, type Cell, CELL_NAMES, demandRows, fell, growthText, HEALTH, type Launch, leaders, ms, namedCode, online, ratesOf, readiness, shortName, TAX_NAMES, ugx } from './regions';
import type { RegionsController } from './regionsController';
import { AdoptionMap } from './RegionsMap';
import type { Place } from './RegionsSheet';
import { countryName, num, pct, WINDOWS } from './usersGrowth';

type Props = { r: RegionsController };
type Opens = { onOpen: (country?: string) => void };

const go = (href: string) => router.push(href as Href);
export const wordsOf = (r: RegionsController) => WINDOWS.find((w) => w.key === r.period)!.words;

export function KpiStrip({ r }: Props) {
  const { data } = r;
  const { up, all } = online(data.cells);
  const best = data.rates?.fastest;
  const tiles: { icon: IconName; label: string; value: string; more?: string }[] = [
    { icon: 'globe', label: 'Active countries', value: num(data.countries.length) },
    { icon: 'wifi', label: 'Cells online', value: `${up}/${all}` },
    { icon: 'rise', label: 'Fastest growth', value: best ? shortName(best.code) : '—', more: best ? growthText(best.growth) : undefined },
    { icon: 'people', label: 'Diaspora', value: num(data.diaspora) },
    { icon: 'bolt', label: 'Latency', value: ms(data.latency_ms) },
  ];
  return (
    <Card style={s.strip}>
      {tiles.map((t, i) => (
        <View key={t.label} style={[s.kpi, i === 2 && s.kpiWide]} accessible accessibilityLabel={`${t.label}: ${t.value}${t.more ? ` ${t.more}` : ''}`}>
          {i > 0 ? <View style={s.kpiRule} /> : null}
          <View style={s.kpiTile}>
            <Icon name={t.icon} size={27} color={Growth.tileIcon} />
          </View>
          <View>
            <Text style={s.kpiLabel}>{t.label}</Text>
            <Text style={s.kpiValue}>
              {t.value}
              {t.more ? <Text style={s.kpiMore}>{`  ${t.more}`}</Text> : null}
            </Text>
          </View>
        </View>
      ))}
    </Card>
  );
}

export function MapCard({ r }: Props) {
  return (
    <Card style={s.map}>
      <AdoptionMap data={r.data} />
      <View style={s.mapHead} pointerEvents="none">
        <Text style={s.title}>Regional adoption map</Text>
        <Text style={s.sub}>{`Users by country (last ${wordsOf(r)})`}</Text>
      </View>
    </Card>
  );
}

const BOARD_COLUMNS = ['#', 'Country', 'Users', 'Active learners', 'Teachers', 'Schools', 'Growth', 'Conversion', 'MRR (UGX)'];

export function LeaderCard({ r, onOpen }: Props & Opens) {
  const widths = [s.cNo, s.cCountry, s.cUsers, s.cLearners, s.cTeachers, s.cSchools, s.cGrowth, s.cPaid, s.cMrr];
  return (
    <Card style={s.card}>
      <View style={s.headRow}>
        <View style={s.fill}>
          <Text style={s.title}>Country leaderboard</Text>
          <Text style={s.sub}>{`Performance by country (last ${wordsOf(r)})`}</Text>
        </View>
        <Tap label="View district drill down" onPress={() => onOpen()} style={s.drill} hoverStyle={s.drillHover}>
          <Text style={s.drillText}>View district drill down</Text>
          <Icon name="chevronRight" size={14} color={Maple.white} />
        </Tap>
      </View>
      <View style={[s.row, s.tableHead]}>
        {BOARD_COLUMNS.map((c, i) => (
          <Text key={c} style={[s.th, widths[i]]} numberOfLines={1}>
            {c}
          </Text>
        ))}
      </View>
      {leaders(r.data).map((c, i) => {
        const x = ratesOf(r.data, c.code);
        const cells = [num(c.users), num(c.active_learners), num(c.teachers), num(c.schools), growthText(x?.growth), rated(x?.conversion, '%'), ugx(c.mrr_ugx)];
        return (
          <Tap key={c.code} label={`${namedCode(c.code)}: ${cells.map((v, k) => `${BOARD_COLUMNS[k + 2]} ${v}`).join(', ')}. Open its districts`} onPress={() => onOpen(c.code)} style={[s.row, s.rule]} hoverStyle={s.hover}>
            <Text style={[s.td, s.cNo]}>{i + 1}</Text>
            <View style={[s.cCountry, s.country]}>
              <View style={s.flag}>
                <CountryFlag country={countryName(c.code)} small />
              </View>
              <Text style={s.td} numberOfLines={1}>
                {namedCode(c.code)}
              </Text>
            </View>
            {cells.map((v, k) => (
              <Text key={BOARD_COLUMNS[k + 2]} style={[s.td, widths[k + 2], k === 4 && s.growth, k === 4 && fell(x?.growth) && s.fell]} numberOfLines={1}>
                {v}
              </Text>
            ))}
          </Tap>
        );
      })}
    </Card>
  );
}

const TONES: Readonly<Record<Cell['status'], { ink: string; soft: string; text: string }>> = {
  healthy: { ink: Growth.people, soft: Growth.mint, text: Growth.mintText },
  degraded: { ink: Growth.slow, soft: Growth.amberTint, text: Growth.amberText },
  unavailable: { ink: Maple.error, soft: Maple.errorSoft, text: Maple.errorText },
};

export function HealthPill({ status, small = false }: { status: Cell['status']; small?: boolean }) {
  const tone = TONES[status];
  return (
    <View style={[s.pill, small && s.pillSmall, { backgroundColor: tone.soft }]}>
      <Text style={[s.pillText, small && s.pillTextSmall, { color: tone.text }]}>{HEALTH[status]}</Text>
    </View>
  );
}

export const cellSaid = (c: Cell) => `${CELL_NAMES[c.cell].name}, ${CELL_NAMES[c.cell].region}: ${HEALTH[c.status]}, ${ms(c.latency_ms)}. Open its details`;
export type OpensCell = { onCell: (p: Place) => void };

export function CellCard({ r, onCell }: Props & OpensCell) {
  return (
    <Card style={[s.card, s.fillDown]}>
      <Text style={s.title}>Regional cell health</Text>
      <Text style={s.sub}>Connectivity and service health by cell</Text>
      <View style={s.cells}>
        {r.data.cells.map((c) => {
          const tone = TONES[c.status];
          const lit = barsLit(c);
          return (
            <Tap key={c.cell} label={cellSaid(c)} onPress={() => onCell({ cell: c.cell })} style={s.cell} hoverStyle={s.hover}>
              <View style={s.cellTop}>
                <View style={[s.dot, { backgroundColor: tone.ink }]} />
                <Text style={[s.cellName, s.fill]} numberOfLines={1}>
                  {CELL_NAMES[c.cell].name}
                </Text>
                <HealthPill status={c.status} small />
              </View>
              <View style={s.cellLow}>
                <View style={s.fill}>
                  <Text style={s.cellLabel}>Latency</Text>
                  <Text style={s.cellValue}>{ms(c.latency_ms)}</Text>
                </View>
                <View style={s.bars}>
                  {Array.from({ length: BARS }, (_, i) => (
                    <View key={i} style={[s.barUp, { height: 7 + i * 3.6, backgroundColor: tone.ink }, i >= lit && s.barOut]} />
                  ))}
                </View>
              </View>
            </Tap>
          );
        })}
      </View>
    </Card>
  );
}

function Mark({ on, said, width }: { on: boolean; said: string; width: object }) {
  return (
    <View style={[s.mark, width]} accessible accessibilityLabel={`${said}: ${on ? 'yes' : 'no'}`}>
      {on ? <Icon name="tick" size={16} color={Growth.rise} /> : <Text style={s.td}>–</Text>}
    </View>
  );
}

const READY_COLUMNS = ['Country', 'Live', 'Pilot', 'Waitlist', 'Curriculum', ...BOARDS, 'Payments', 'Tax residency', 'Routing'];
export const CURRICULA = '/command/curricula';
export const INTEGRATIONS = '/command/finance/integrations';
export const TAX = '/command/finance/tax';

export function LaunchCard({ r }: Props) {
  const widths = [s.lCountry, s.lStage, s.lStage, s.lWait, s.lCurriculum, ...BOARDS.map(() => s.lBoard), s.lPay, s.lTax, s.lRoute];
  return (
    <Card style={[s.card, s.launch]}>
      <Text style={s.title}>Launch readiness</Text>
      <Text style={s.sub}>Country launch and compliance readiness</Text>
      <View style={[s.row, s.tableHead, s.afterSub]}>
        {READY_COLUMNS.map((c, i) => (
          <Text key={c} style={[s.th, widths[i]]} numberOfLines={1}>
            {c}
          </Text>
        ))}
      </View>
      {readiness(r.data).map((l) => (
        <LaunchRow key={l.country} l={l} />
      ))}
    </Card>
  );
}

function LaunchRow({ l }: { l: Launch }) {
  const name = shortName(l.country);
  const code = namedCode(l.country).slice(name.length);
  return (
    <View style={[s.row, s.rule]}>
      <Text style={[s.td, s.lCountry]} numberOfLines={1}>
        <Text style={s.strong}>{name}</Text>
        {code}
      </Text>
      <Mark on={l.stage === 'live'} said={`${name}, live`} width={s.lStage} />
      <Mark on={l.stage === 'pilot'} said={`${name}, pilot`} width={s.lStage} />
      <Text style={[s.td, s.lWait]}>{num(l.waiting)}</Text>
      <Tap role="link" label={`${name}: ${l.curriculum}. Open Curricula`} onPress={() => go(CURRICULA)} style={s.lCurriculum} hoverStyle={s.linkOn}>
        <Text style={s.td} numberOfLines={1}>
          {l.curriculum}
        </Text>
      </Tap>
      {BOARDS.map((b) => (
        <Mark key={b} on={l.board === b} said={`${name}, ${b}`} width={s.lBoard} />
      ))}
      <Tap role="link" label={`${name}: payments ${l.payments ? 'ready' : 'not ready'} (${l.rails.join(', ') || 'none chosen'}). Open Integrations`} onPress={() => go(INTEGRATIONS)} style={[s.mark, s.lPay]} hoverStyle={s.linkOn}>
        {l.payments ? <Icon name="tick" size={16} color={Growth.rise} /> : <Text style={s.td}>–</Text>}
      </Tap>
      <Tap role="link" label={`${name}: tax residency ${TAX_NAMES[l.tax]}. Open Tax & VAT`} onPress={() => go(TAX)} style={s.lTax} hoverStyle={s.linkOn}>
        <Text style={[s.td, s.middle]}>{TAX_NAMES[l.tax]}</Text>
      </Tap>
      <Mark on={l.routing} said={`${name}, routing`} width={s.lRoute} />
    </View>
  );
}

export function DemandCard({ r }: Props) {
  const rows = demandRows(r.data);
  return (
    <Card style={[s.card, s.demand]}>
      <Text style={s.title}>Expansion demand</Text>
      <Text style={s.sub}>Waitlist demand by curriculum (last 6 months)</Text>
      <View style={[s.wanted, s.wantedHead]}>
        <Text style={[s.th, s.wName]}>Curriculum</Text>
        <Text style={[s.th, s.wCount]}>Waitlist</Text>
        <Text style={[s.th, s.fill]}>Demand (relative)</Text>
      </View>
      {rows.map((x) => (
        <View key={x.curriculum} style={[s.wanted, s.rule]} accessible accessibilityLabel={`${x.curriculum}: ${num(x.waiting)} waiting, ${pct(x.pct)} of the most wanted`}>
          <Text style={[s.td, s.strong, s.wName]}>{x.curriculum}</Text>
          <Text style={[s.td, s.wCount]}>{num(x.waiting)}</Text>
          <View style={s.track}>
            <View style={[s.wantedBar, { width: `${x.pct}%` }]} />
          </View>
          <Text style={[s.td, s.wPct]}>{pct(x.pct)}</Text>
        </View>
      ))}
      {rows.length ? null : <Text style={s.none}>Nobody has asked for another curriculum in six months.</Text>}
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  fillDown: { flexGrow: 1 },
  middle: { textAlign: 'center' },
  strong: { fontWeight: '600' },
  strip: { flexDirection: 'row', padding: 0, paddingHorizontal: 18, paddingVertical: 14, borderRadius: Radii.card },
  kpi: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  kpiWide: { flex: 1.18 },
  kpiRule: { width: 1, height: 45, marginRight: 30, backgroundColor: Maple.borderStrong },
  kpiTile: { width: 46, height: 44, marginRight: 20, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: Growth.tile },
  kpiLabel: { fontSize: 14.4, lineHeight: 20, color: Maple.navy },
  kpiValue: { fontSize: 26, lineHeight: 33, fontWeight: '700', letterSpacing: -0.4, color: Maple.navy },
  kpiMore: { color: Growth.rise },
  map: { flex: 0.763, minWidth: 0, padding: 0, borderRadius: Radii.card, overflow: 'hidden' },
  mapHead: { position: 'absolute', left: 15, top: 7 },
  card: { padding: 0, paddingHorizontal: 13, paddingTop: 7, paddingBottom: 12, borderRadius: Radii.card },
  title: { fontSize: 18.2, lineHeight: 25, fontWeight: '700', letterSpacing: -0.2, color: Maple.navy },
  sub: { fontSize: 13.4, lineHeight: 18, color: Maple.body },
  none: { fontSize: 13, lineHeight: 19, color: Maple.secondary, paddingVertical: Space.md },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingBottom: 5 },
  drill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 29, paddingHorizontal: 13, borderRadius: 6, backgroundColor: Maple.blue },
  drillHover: { backgroundColor: Maple.blueHover },
  drillText: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: Maple.white },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 26 },
  tableHead: { minHeight: 24, borderRadius: 3, backgroundColor: Growth.head },
  rule: { borderBottomWidth: 1, borderBottomColor: Maple.border },
  hover: { backgroundColor: Maple.blueSoft },
  afterSub: { marginTop: 5 },
  th: { fontSize: 12.4, lineHeight: 17, fontWeight: '600', color: Maple.navy },
  td: { fontSize: 13, lineHeight: 18, color: Maple.navy },
  growth: { fontWeight: '600', color: Growth.rise },
  fell: { color: Growth.amberText },
  country: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flag: { width: 18 },
  cNo: { width: 22, paddingLeft: 8 },
  cCountry: { flex: 1, minWidth: 0, paddingLeft: 8 },
  cUsers: { width: 46, textAlign: 'right' },
  cLearners: { width: 95, textAlign: 'right' },
  cTeachers: { width: 61, textAlign: 'right' },
  cSchools: { width: 56, textAlign: 'right' },
  cGrowth: { width: 53, textAlign: 'right' },
  cPaid: { width: 80, textAlign: 'center' },
  cMrr: { width: 106, textAlign: 'right' },
  pill: { height: 24, justifyContent: 'center', paddingHorizontal: 9, borderRadius: 6 },
  pillSmall: { height: 20, paddingHorizontal: 5, borderRadius: 5 },
  pillText: { fontSize: 13, lineHeight: 17, fontWeight: '700' },
  pillTextSmall: { fontSize: 11, lineHeight: 16, fontWeight: '600' },
  cells: { flexDirection: 'row', gap: 12, paddingTop: 9, flexGrow: 1 },
  cell: { flex: 1, minWidth: 0, justifyContent: 'space-between', gap: 12, padding: 8, paddingRight: 6, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border },
  cellTop: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 9, height: 9, borderRadius: 4.5 },
  cellName: { fontSize: 12.4, lineHeight: 18, fontWeight: '600', color: Maple.navy },
  cellLow: { flexDirection: 'row', alignItems: 'flex-end', paddingLeft: 3, paddingRight: 13, paddingBottom: 1 },
  cellLabel: { fontSize: 13, lineHeight: 17, color: Maple.body },
  cellValue: { fontSize: 17.6, lineHeight: 22, fontWeight: '700', color: Maple.navy },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 2.4 },
  barUp: { width: 3.4, borderRadius: 1.5 },
  barOut: { opacity: 0.4 },
  launch: { flex: 1.79, minWidth: 0 },
  mark: { alignItems: 'center', justifyContent: 'center' },
  linkOn: { backgroundColor: Maple.blueSoft, borderRadius: 4 },
  lCountry: { flex: 1.7, paddingLeft: 7 },
  lStage: { flex: 0.62, textAlign: 'center' },
  lWait: { flex: 0.8, textAlign: 'right', paddingRight: 8 },
  lCurriculum: { flex: 1.15, paddingLeft: 14 },
  lBoard: { flex: 0.66, textAlign: 'center' },
  lPay: { flex: 0.92, textAlign: 'center' },
  lTax: { flex: 1.32, textAlign: 'center' },
  lRoute: { flex: 0.8, textAlign: 'center' },
  demand: { flex: 1, minWidth: 0 },
  wanted: { flexDirection: 'row', alignItems: 'center', minHeight: 41 },
  wantedHead: { minHeight: 30, borderBottomWidth: 1, borderBottomColor: Maple.border, marginTop: 4 },
  wName: { width: 80 },
  wCount: { width: 64, textAlign: 'right', marginRight: 24 },
  track: { flex: 1, height: 17, borderRadius: 3, backgroundColor: Growth.chip, overflow: 'hidden' },
  wantedBar: { height: 17, borderRadius: 3, backgroundColor: Growth.demand },
  wPct: { width: 42, textAlign: 'right' },
});
