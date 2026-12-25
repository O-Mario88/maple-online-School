/** The cohorts and how many of each still come, day by day: a computer's table and a phone's. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Growth, Maple, Radii, Space } from '@/constants/maple';
import { Card } from '@/features/portal/PortalParts';
import { HIDDEN } from '@/lib/hidden';

import { BASES, type Cohort, cohortName, cohortShort, DAY_NAMES, FIRST_ROWS } from './retention';
import type { RetentionController } from './retentionController';
import { num } from './usersGrowth';

/** The columns whose ground is dark enough for white figures. */
const DARK = 2;
const NOT_YET = 'The rates can’t be worked out just now.';
const NOBODY = 'Nobody the filters show has been followed long enough yet.';

function useRows(cohorts: readonly Cohort[]) {
  const [all, setAll] = useState(false);
  return { rows: all ? cohorts : cohorts.slice(0, FIRST_ROWS), more: Math.max(0, cohorts.length - FIRST_ROWS), all, toggle: () => setAll((was) => !was) };
}

function MoreRows({ more, all, by, onPress }: { more: number; all: boolean; by: string; onPress: () => void }) {
  if (more === 0) return null;
  const label = all ? `Show the newest ${FIRST_ROWS} only` : `Show ${more} older ${by}${more === 1 ? '' : 's'}`;
  return (
    <Tap label={label} onPress={onPress} style={s.more} hoverStyle={s.fade}>
      <Text style={s.moreText}>{label}</Text>
      <Icon name={all ? 'chevronUp' : 'chevronDown'} size={14} color={Maple.blue} />
    </Tap>
  );
}

const said = (c: Cohort, name: string, days: readonly string[]) =>
  `${name}, ${num(c.size)} people: ${days.map((d, i) => `${d} ${c.kept[i] === null ? 'too early' : `${c.kept[i]}%`}`).join(', ')}`;

/** A cell whose day hasn't come: a line from corner to corner. */
const TooEarly = () => (
  <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" {...HIDDEN}>
    <Line x1="0" y1="100%" x2="100%" y2="0" stroke={Growth.heatRule} strokeWidth={1} />
  </Svg>
);

export function CohortCard({ r }: { r: RetentionController }) {
  const { by, basis } = r.cut;
  const cohorts = r.data.rates?.cohorts ?? [];
  const { rows, more, all, toggle } = useRows(cohorts);
  return (
    <Card style={s.card}>
      <Text style={s.title}>{`${by === 'week' ? 'Weekly' : 'Monthly'} Cohort Retention`}</Text>
      <Text style={s.sub}>{`Share of users from each ${BASES[basis].word} ${by} who remain active, by day.`}</Text>
      {rows.length === 0 ? (
        <Text style={s.none}>{r.data.rates ? NOBODY : NOT_YET}</Text>
      ) : (
        <View style={s.table}>
          <View style={[s.row, s.head]}>
            <Text style={[s.th, s.name]}>Cohort</Text>
            <Text style={[s.th, s.size]}>Size</Text>
            {DAY_NAMES.map((d) => (
              <Text key={d} style={[s.th, s.cell]}>
                {d}
              </Text>
            ))}
          </View>
          {rows.map((c) => {
            const name = cohortName(c, by);
            return (
              <View key={c.start} style={[s.row, s.line]} accessible accessibilityLabel={said(c, name, DAY_NAMES)}>
                <Text style={[s.th, s.name]}>{name}</Text>
                <Text style={[s.td, s.size]}>{num(c.size)}</Text>
                {DAY_NAMES.map((d, i) => {
                  const pct = c.kept[i];
                  return (
                    <View key={d} style={[s.cell, s.heat, pct === null ? s.early : { backgroundColor: Growth.heat[i] }]}>
                      {pct === null ? <TooEarly /> : <Text style={[s.share, i < DARK && s.light]}>{`${pct}%`}</Text>}
                    </View>
                  );
                })}
              </View>
            );
          })}
        </View>
      )}
      <MoreRows more={more} all={all} by={by} onPress={toggle} />
    </Card>
  );
}

const PHONE_DAYS = DAY_NAMES.slice(0, 6);

export function PhoneCohorts({ r, phone }: { r: RetentionController; phone: boolean }) {
  const { by } = r.cut;
  const cohorts = r.data.rates?.cohorts ?? [];
  const { rows, more, all, toggle } = useRows(cohorts);
  const text = phone ? s.small : null;
  return (
    <Card style={s.phoneCard}>
      <Text style={s.phoneTitle}>Cohort retention</Text>
      {rows.length === 0 ? (
        <Text style={s.none}>{r.data.rates ? NOBODY : NOT_YET}</Text>
      ) : (
        <View>
          <View style={[s.phoneRow, s.phoneHead]}>
            <Text style={[s.phoneTh, text, s.phoneName]}>{by === 'week' ? 'Week' : 'Month'}</Text>
            <Text style={[s.phoneTh, text, s.phoneSize]}>Size</Text>
            {PHONE_DAYS.map((d) => (
              <Text key={d} style={[s.phoneTh, text, s.phoneCell]}>
                {d}
              </Text>
            ))}
          </View>
          {rows.map((c) => {
            const name = cohortShort(c, by);
            return (
              <View key={c.start} style={s.phoneRow} accessible accessibilityLabel={said(c, name, PHONE_DAYS)}>
                <Text style={[s.phoneTh, text, s.phoneName]}>{name}</Text>
                <Text style={[s.phoneTd, text, s.phoneSize]}>{c.size}</Text>
                {PHONE_DAYS.map((d, i) => {
                  const pct = c.kept[i];
                  return (
                    <View key={d} style={[s.phoneCell, s.phoneHeat, pct === null ? null : { backgroundColor: Growth.heatPhone[i] }]}>
                      <Text style={[s.phoneTd, text, pct !== null && i < DARK && s.light]}>{pct === null ? '—' : `${pct}%`}</Text>
                    </View>
                  );
                })}
              </View>
            );
          })}
        </View>
      )}
      {rows.some((c) => c.kept.slice(0, PHONE_DAYS.length).includes(null)) ? <Text style={s.foot}>— Follow-up window still open</Text> : null}
      <MoreRows more={more} all={all} by={by} onPress={toggle} />
    </Card>
  );
}

const s = StyleSheet.create({
  fade: { opacity: 0.7 },
  card: { flex: 1.27, minWidth: 0, padding: 0, paddingHorizontal: 13, paddingTop: 9, paddingBottom: 12, borderRadius: Radii.card },
  title: { fontSize: 18.5, lineHeight: 26, fontWeight: '700', letterSpacing: -0.2, color: Maple.navy, paddingLeft: 3 },
  sub: { fontSize: 13.6, lineHeight: 20, color: Maple.body, paddingLeft: 3 },
  none: { fontSize: 13, lineHeight: 19, color: Maple.secondary, paddingVertical: Space.md, paddingLeft: 3 },
  table: { marginTop: 13, borderWidth: 1, borderColor: Growth.heatRule, borderRadius: 4, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'stretch', minHeight: 34 },
  line: { borderTopWidth: 1, borderTopColor: Growth.heatRule },
  head: { backgroundColor: Maple.canvas },
  th: { fontSize: 13.4, lineHeight: 18, fontWeight: '600', color: Maple.navy, textAlignVertical: 'center', alignSelf: 'center' },
  td: { fontSize: 13.4, lineHeight: 18, color: Maple.navy, alignSelf: 'center' },
  name: { width: '19.5%', paddingLeft: 14 },
  size: { width: '10.5%', textAlign: 'center' },
  cell: { flex: 1, textAlign: 'center' },
  heat: { alignItems: 'center', justifyContent: 'center' },
  early: { borderLeftWidth: 1, borderLeftColor: Growth.heatRule },
  share: { fontSize: 13.4, lineHeight: 18, fontWeight: '600', color: Maple.navy },
  light: { color: Maple.white },
  more: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, minHeight: 28, marginTop: 6, paddingHorizontal: 3 },
  moreText: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: Maple.blue },
  phoneCard: { padding: Space.md, borderRadius: Radii.card },
  phoneTitle: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: Maple.navy, paddingBottom: Space.sm },
  phoneRow: { flexDirection: 'row', alignItems: 'center', minHeight: 34 },
  phoneHead: { backgroundColor: Maple.canvas },
  phoneTh: { fontSize: 13.6, lineHeight: 18, fontWeight: '700', color: Maple.navy },
  phoneTd: { fontSize: 13.6, lineHeight: 18, color: Maple.navy },
  small: { fontSize: 11.6, lineHeight: 16 },
  phoneName: { width: '18%', paddingLeft: 3 },
  phoneSize: { width: '12%', textAlign: 'center' },
  phoneCell: { flex: 1, textAlign: 'center' },
  phoneHeat: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Maple.surface },
  foot: { fontSize: 12.5, lineHeight: 18, color: Maple.secondary, paddingTop: 2 },
});
