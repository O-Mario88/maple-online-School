/** Recruitment & transitions' figures (Edwin's School Connect mockup 20): the five totals, the funnel, the trend and the year's transitions. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';

import { Icon } from '@/components/icon';
import { Categorical, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { AreaChart } from '@/features/command/kit/CmdCharts';
import { Card } from '@/features/portal/PortalParts';

import type { Change, FunnelRow, KpiRow, RecruitmentPage } from './recruitment';

/** How much room the page has: a phone, a narrow window beside the menu, or a wide one. */
export type Room = 'phone' | 'narrow' | 'wide';

export function CardTitle({ title, line }: { title: string; line: string }) {
  return (
    <View style={s.fill}>
      <Text style={s.title} accessibilityRole="header">
        {title}
      </Text>
      <Text style={s.line}>{line}</Text>
    </View>
  );
}

const WAY = {
  up: { icon: 'arrowUpRight', color: Maple.successText },
  down: { icon: 'arrowDownRight', color: Maple.errorText },
  level: { icon: 'minus', color: Maple.body },
} as const;

function Moved({ change, big }: { change: Change; big?: boolean }) {
  const { icon, color } = WAY[change.way];
  return (
    <View style={s.moved}>
      <Icon name={icon} size={big ? 20 : 16} color={color} />
      <Text style={[big ? s.movedBig : s.movedText, { color }]}>{change.text}</Text>
    </View>
  );
}

export function KpiCard({ k }: { k: KpiRow }) {
  return (
    <Card style={s.kpi}>
      <View style={s.kpiHead}>
        <Icon name={k.icon} size={28} color={Maple.blue} />
        <View style={s.fill}>
          <Text style={s.kpiTitle}>{k.title}</Text>
          <Text style={s.small}>{k.line}</Text>
        </View>
      </View>
      <View style={s.kpiFoot}>
        <Text style={s.figure}>{k.value}</Text>
        {k.change ? (
          <View>
            <Moved change={k.change} />
            <Text style={s.small}>{k.change.vs}</Text>
          </View>
        ) : null}
      </View>
    </Card>
  );
}

const BAND = 56;
const BAND_GAP = 2;
/** How much of the width each edge of the funnel keeps, as the mockup draws it. */
const EDGES = [1, 0.79, 0.6, 0.43, 0.33];
const FILLS = [Maple.blueHover, Maple.blue, Categorical.sky, Maple.blueLine];
const INK = [Maple.white, Maple.white, Maple.navy, Maple.navy];

function FunnelShape({ rows }: { rows: FunnelRow[] }) {
  const [width, setWidth] = useState(0);
  const inset = (i: number) => ((1 - EDGES[i]) * width) / 2;
  return (
    <View style={s.shape} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {width > 0 ? (
        <Svg width={width} height={rows.length * (BAND + BAND_GAP)} style={StyleSheet.absoluteFill}>
          {rows.map((r, i) => {
            const top = i * (BAND + BAND_GAP);
            const [left, next] = [inset(i), inset(i + 1)];
            return <Polygon key={r.label} points={`${left},${top} ${width - left},${top} ${width - next},${top + BAND} ${next},${top + BAND}`} fill={FILLS[i]} />;
          })}
        </Svg>
      ) : null}
      {rows.map((r, i) => (
        <View key={r.label} style={s.band}>
          <Text style={[s.bandLabel, { color: INK[i] }]}>{r.label}</Text>
          <Text style={[s.bandValue, { color: INK[i] }]}>{r.value}</Text>
        </View>
      ))}
    </View>
  );
}

export function FunnelCard({ rows, room }: { rows: FunnelRow[]; room: Room }) {
  return (
    <Card style={s.card}>
      <CardTitle title="Conversion funnel: discovery to admission" line="External candidates · Last 30 days" />
      <View style={[s.funnel, room === 'phone' && s.stack]}>
        <View style={room === 'phone' ? undefined : s.funnelShape}>
          <FunnelShape rows={rows} />
        </View>
        <View style={room === 'phone' ? undefined : s.funnelList}>
          {rows.map((r, i) => (
            <View key={r.label} style={[s.stage, i > 0 && s.rule]}>
              <Icon name="check" size={24} color={Maple.success} />
              <View style={s.fill}>
                <Text style={s.strong}>{r.label}</Text>
                <Text style={s.small}>{r.line}</Text>
              </View>
              <Text style={s.count}>{r.count}</Text>
            </View>
          ))}
        </View>
      </View>
    </Card>
  );
}

const CHART = 232;

export function TrendCard({ trend, room }: { trend: RecruitmentPage['trend']; room: Room }) {
  const { last } = trend;
  return (
    <Card style={s.card}>
      <View style={s.trendHead}>
        <CardTitle title="Recruitment trend" line="External candidates (discovery) · Last 12 months" />
        <View style={s.tip} accessible accessibilityLabel={`${last.label}: ${last.value}${last.change ? `, ${last.change.text}` : ''}`}>
          <Text style={s.small}>{last.label}</Text>
          <View style={s.tipRow}>
            <Text style={s.tipValue}>{last.value}</Text>
            {last.change ? <Moved change={last.change} /> : null}
          </View>
        </View>
      </View>
      {trend.empty ? (
        <Text style={s.line}>The trend appears once enough people have visited your school’s profile in a month.</Text>
      ) : (
        <AreaChart labels={trend.labels} series={[{ name: 'Discovery', color: Maple.blue, values: trend.values, fill: true, dots: true }]} max={trend.max} ticks={5} height={CHART} right={Space.sm} format={(n) => n.toLocaleString('en-US')} every={room === 'phone' ? 2 : 1} />
      )}
    </Card>
  );
}

export function TransitionCard({ t, school, room }: { t: RecruitmentPage['transition']; school: string; room: Room }) {
  return (
    <Card style={s.card}>
      <CardTitle title="Independent to institutional transition" line={`Learners moving from independent learning to ${school}`} />
      <View style={[s.transition, room === 'phone' && s.stack]}>
        <View style={s.moves}>
          <Icon name="cap" size={32} color={Maple.blue} />
          <View style={s.shrink}>
            <Text style={s.figure}>{t.count}</Text>
            <Text style={s.small}>transitions (last 12 months)</Text>
          </View>
        </View>
        {t.change ? (
          <View style={[s.compare, room !== 'phone' && s.compareRule]}>
            <Moved change={t.change} big />
            <Text style={s.small}>vs. prior 12 months</Text>
          </View>
        ) : null}
        <View style={[s.track, room === 'phone' && s.trackPhone, !t.good && s.trackBad]}>
          <View style={s.moved}>
            <Icon name={t.good ? 'check' : 'info'} size={20} color={t.good ? Maple.successText : Maple.warningText} />
            <Text style={[s.trackTitle, !t.good && s.trackTitleBad]}>{t.track}</Text>
          </View>
          <Text style={s.trackLine}>{t.line}</Text>
        </View>
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  stack: { flexDirection: 'column', alignItems: 'stretch' },
  card: { flex: 1, padding: Space.lg, gap: Space.md },
  title: { ...TypeScale.cardTitle, color: Maple.navy },
  line: { ...TypeScale.bodySecondary, color: Maple.body },
  small: { ...TypeScale.meta, color: Maple.body },
  strong: { ...TypeScale.button, color: Maple.navy },
  figure: { ...TypeScale.kpi, color: Maple.navy },
  moved: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  movedText: { ...TypeScale.label },
  movedBig: { ...TypeScale.cardTitle },
  kpi: { flex: 1, padding: Space.md, gap: Space.sm, justifyContent: 'space-between' },
  kpiHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  kpiTitle: { ...TypeScale.button, color: Maple.navy },
  kpiFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: Space.sm },
  funnel: { flexDirection: 'row', alignItems: 'center', gap: Space.lg },
  funnelShape: { flex: 40, minWidth: 0 },
  funnelList: { flex: 60, minWidth: 0 },
  shape: { gap: BAND_GAP },
  band: { height: BAND, alignItems: 'center', justifyContent: 'center' },
  bandLabel: { ...TypeScale.label },
  bandValue: { ...TypeScale.cardTitle },
  stage: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: BAND + BAND_GAP, paddingVertical: Space.xs },
  rule: { borderTopWidth: 1, borderTopColor: Maple.border },
  count: { ...TypeScale.bodySecondary, color: Maple.navy },
  trendHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  tip: { paddingHorizontal: Space.md, paddingVertical: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  tipValue: { ...TypeScale.button, color: Maple.navy },
  transition: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.md },
  moves: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, flexShrink: 1 },
  compare: { gap: Space.xxs },
  compareRule: { borderLeftWidth: 1, borderLeftColor: Maple.border, paddingLeft: Space.md },
  track: { flexGrow: 1, flexBasis: 220, minWidth: 0, gap: Space.xs, padding: Space.md, borderRadius: Radii.control, backgroundColor: Maple.successSoft },
  trackPhone: { flexBasis: 'auto' },
  trackBad: { backgroundColor: Maple.warningSoft },
  trackTitle: { ...TypeScale.button, color: Maple.successText },
  trackTitleBad: { color: Maple.warningText },
  trackLine: { ...TypeScale.meta, color: Maple.navy },
});
