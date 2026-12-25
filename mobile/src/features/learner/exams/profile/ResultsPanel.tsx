/** National Results on a school's profile (mockup 04): each year's grades as bars, then the same figures in a table. */
import { StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Categorical, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';

import type { ProfileResults } from './profile';

const CHART_HEIGHT = 200;
/** Where the grid's lines fall, in percent. */
const STEP = 10;
const LABEL_ROOM = 22;
/** Wide enough for "100%", so a narrow bar's figure stays on one line. */
const BAR_LABEL = 36;
const INKS = [Categorical.blue, Categorical.sky, Maple.blueLine] as const;

/** Below this width a cell's count goes under its share, and a bar's figure leaves its percent sign to the axis. */
const NARROW = 600;

function Bars({ results, narrow }: { results: ProfileResults; narrow: boolean }) {
  const most = Math.max(...results.years.flatMap((y) => y.shares), STEP);
  const top = Math.min(Math.ceil((most + 1) / STEP) * STEP, 100);
  const gap = top > STEP * 6 ? STEP * 2 : STEP;
  const lines = Array.from({ length: Math.floor(top / gap) + 1 }, (_, i) => i * gap);
  const heightOf = (share: number) => (share / top) * CHART_HEIGHT;
  const spoken = results.years.map((y) => `${y.year}: ${y.shares.map((n, i) => `${results.series[i].label} ${n}%`).join(', ')}`).join('; ');
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={spoken}>
      <Text style={s.axis}>% of Candidates</Text>
      <View style={s.chart}>
        {lines.map((n) => (
          <View key={n} style={[s.line, { bottom: heightOf(n) + LABEL_ROOM }]}>
            <Text style={s.tickLabel}>{n}%</Text>
            <View style={s.rule} />
          </View>
        ))}
        <View style={s.years}>
          {results.years.map((y) => (
            <View key={y.year} style={s.year}>
              <View style={s.bars}>
                {y.shares.map((n, i) => (
                  <View key={results.series[i].key} style={s.barColumn}>
                    <Text style={s.barLabel}>{narrow ? n : `${n}%`}</Text>
                    <View style={[s.bar, { height: heightOf(n), backgroundColor: INKS[i] }]} />
                  </View>
                ))}
              </View>
              <Text style={s.yearLabel}>{y.year}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

export function ResultsPanel({ results }: { results: ProfileResults }) {
  const narrow = useWindowDimensions().width < NARROW;
  const fit = (text: string) => (narrow ? text.replace(' (', '\n(') : text);
  return (
    <>
      <View>
        <Text style={s.title} accessibilityRole="header">
          {results.title}
        </Text>
        <Text style={s.small}>{results.subtitle}</Text>
      </View>
      <Bars results={results} narrow={narrow} />
      <View style={s.legend}>
        {results.series.map((x, i) => (
          <View key={x.key} style={s.legendItem}>
            <View style={[s.swatch, { backgroundColor: INKS[i] }]} />
            <Text style={s.meta}>{x.label}</Text>
          </View>
        ))}
      </View>
      <View style={s.table}>
        <View style={[s.row, s.head]}>
          {results.head.map((h, i) => (
            <Text key={h} style={[s.cell, narrow && s.cellNarrow, i === 0 && (narrow ? s.firstNarrow : s.first), i === 1 && s.second, s.headText]}>
              {fit(h)}
            </Text>
          ))}
        </View>
        {results.rows.map((row) => (
          <View key={row[0]} style={[s.row, s.topLine]}>
            {row.map((value, i) => (
              <Text key={results.head[i]} style={[s.cell, narrow && s.cellNarrow, i === 0 && (narrow ? s.firstNarrow : s.first), i === 1 && s.second]}>
                {fit(value)}
              </Text>
            ))}
          </View>
        ))}
      </View>
    </>
  );
}

const s = StyleSheet.create({
  title: { ...TypeScale.sectionTitle, color: L.navy },
  small: { ...TypeScale.bodySecondary, color: L.body },
  meta: { ...TypeScale.meta, color: L.navy },
  axis: { ...TypeScale.meta, color: L.body },
  chart: { height: CHART_HEIGHT + LABEL_ROOM * 2 },
  line: { position: 'absolute', left: 0, right: 0, height: 0, flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  tickLabel: { ...TypeScale.meta, width: 36, textAlign: 'right', color: L.body },
  rule: { flex: 1, height: 1, backgroundColor: Maple.border },
  years: { position: 'absolute', left: 44, right: 0, bottom: 0, flexDirection: 'row', gap: Space.sm },
  year: { flex: 1, minWidth: 0, justifyContent: 'flex-end' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center' },
  barColumn: { flex: 1, maxWidth: 40, minWidth: 0, alignItems: 'center' },
  barLabel: { ...TypeScale.meta, width: BAR_LABEL, textAlign: 'center', letterSpacing: -0.4, fontWeight: '600', color: L.navy },
  bar: { width: '100%', borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  yearLabel: { ...TypeScale.meta, height: LABEL_ROOM, lineHeight: LABEL_ROOM, textAlign: 'center', color: L.navy },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Space.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  swatch: { width: 14, height: 14, borderRadius: 3 },
  table: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center' },
  topLine: { borderTopWidth: 1, borderTopColor: Maple.border },
  head: { backgroundColor: Maple.blueSoft },
  headText: { fontWeight: '700' },
  cell: { ...TypeScale.meta, flex: 1, minWidth: 0, paddingVertical: Space.xs, paddingHorizontal: Space.xxs, textAlign: 'center', color: L.navy },
  cellNarrow: { paddingHorizontal: 2 },
  first: { flex: 0.45 },
  firstNarrow: { flex: 0.6 },
  second: { flex: 0.85 },
});
