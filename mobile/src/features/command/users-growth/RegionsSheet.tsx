/** Regions' breakdown: a server region, its countries and their districts, or the countries beside one another. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Growth, Maple, Space } from '@/constants/maple';
import { Choice, Choices, FormLabel } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';

import { rated } from './engagement';
import { CELL_NAMES, type CellKey, cellOf, districtRows, fell, growthText, HEALTH, type Market, ms, namedCode, ratesOf, type Regions, shortName, ugx } from './regions';
import { clock, num, pct } from './usersGrowth';

/** What the breakdown opens on. */
export interface Place {
  cell: CellKey;
  country?: string;
}
export const placeOf = (d: Regions, country?: string): Place => ({ cell: (country && cellOf(d, country)) || 'ea', country });

type View_ = 'places' | 'compare';

export function BreakdownSheet({ data, words, start, onClose }: { data: Regions; words: string; start: Place; onClose: () => void }) {
  const [view, setView] = useState<View_>('places');
  const [cell, setCell] = useState(start.cell);
  const [open, setOpen] = useState(start.country ?? '');
  const markets = data.countries.filter((c) => c.cell === cell);
  return (
    <FormSheet visible title="Regional breakdown" onClose={onClose}>
      <Choices>
        <Choice label="Districts" on={view === 'places'} onPress={() => setView('places')} />
        <Choice label="Compare countries" on={view === 'compare'} onPress={() => setView('compare')} />
      </Choices>
      {view === 'compare' ? (
        <Compare data={data} words={words} />
      ) : (
        <>
          <FormLabel>Region</FormLabel>
          <Choices>
            {data.cells.map((c) => (
              <Choice key={c.cell} label={CELL_NAMES[c.cell].region} on={c.cell === cell} onPress={() => setCell(c.cell)} />
            ))}
          </Choices>
          <Health data={data} cell={cell} />
          {markets.map((c) => (
            <Country key={c.code} market={c} open={c.code === open} onPress={() => setOpen(c.code === open ? '' : c.code)} />
          ))}
          {markets.length ? null : <Text style={s.quiet}>Nobody on Maple is in this region yet.</Text>}
        </>
      )}
    </FormSheet>
  );
}

function Health({ data, cell }: { data: Regions; cell: CellKey }) {
  const c = data.cells.find((x) => x.cell === cell);
  if (!c) return null;
  const heard = c.heard_at ? `last heard from at ${clock(c.heard_at)}` : 'never heard from';
  const now = c.status === 'unavailable' ? heard : `${ms(c.latency_ms)}, ${rated(c.failed_pct, '%')} of requests failing, ${heard}`;
  return (
    <View style={s.health}>
      <Text style={s.text}>{`${CELL_NAMES[cell].name}: ${HEALTH[c.status]}, ${now}.`}</Text>
      <Text style={s.quiet}>{`Data-protection laws: ${c.laws.join('; ') || 'none recorded'}.`}</Text>
    </View>
  );
}

function Country({ market, open, onPress }: { market: Market; open: boolean; onPress: () => void }) {
  const { currency, mrr_local, mrr_usd } = market;
  const also = [currency !== 'UGX' && mrr_local !== null ? `${currency} ${num(mrr_local)}` : '', mrr_usd === null ? '' : `USD ${num(mrr_usd)}`].filter(Boolean).join(', ');
  return (
    <View style={s.country}>
      <Tap label={`${namedCode(market.code)}: ${num(market.users)} users, ${num(market.schools)} schools`} expanded={open} onPress={onPress} style={s.countryRow} hoverStyle={s.hover}>
        <Text style={[s.strong, s.fill]}>{namedCode(market.code)}</Text>
        <Text style={s.text}>{`${num(market.users)} users`}</Text>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={15} color={Maple.navy} />
      </Tap>
      {open ? (
        <View style={s.districts}>
          <Text style={s.quiet}>{`Subscriptions bring in ${ugx(market.mrr_ugx)} a month${also ? ` (${also})` : ''}. People are counted in the district their school gives.`}</Text>
          {districtRows(market).map((d) => (
            <View key={d.name} style={s.district} accessible accessibilityLabel={`${d.name}: ${num(d.users)} users, ${pct(d.pct)}, ${num(d.schools)} schools`}>
              <Text style={[s.text, s.place]} numberOfLines={1}>
                {d.name}
              </Text>
              <View style={s.track}>
                <View style={[s.bar, { width: `${d.pct}%` }]} />
              </View>
              <Text style={[s.text, s.figure]}>{num(d.users)}</Text>
              <Text style={[s.quiet, s.schools]}>{`${num(d.schools)} schools`}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Compare({ data, words }: { data: Regions; words: string }) {
  const heads = ['Growth', 'Kept', 'UGX per user', 'New schools'];
  return (
    <View>
      <Text style={s.quiet}>{`Growth and new schools are of the last ${words}. Kept is the share still coming 30 days after joining, and UGX per user is the month’s subscriptions over everyone with an account.`}</Text>
      <View style={[s.compare, s.head]}>
        <Text style={[s.strong, s.market]}>Market</Text>
        {heads.map((h) => (
          <Text key={h} style={[s.strong, s.cell]}>
            {h}
          </Text>
        ))}
      </View>
      {data.countries.map((c) => {
        const r = ratesOf(data, c.code);
        const cells = [growthText(r?.growth), rated(r?.kept, '%'), rated(r?.arpu_ugx), num(c.schools_joined)];
        return (
          <View key={c.code} style={s.compare} accessible accessibilityLabel={`${shortName(c.code)}: ${cells.map((v, i) => `${heads[i]} ${v}`).join(', ')}`}>
            <Text style={[s.strong, s.market]}>{shortName(c.code)}</Text>
            {cells.map((v, i) => (
              <Text key={heads[i]} style={[s.text, s.cell, i === 0 && (fell(r?.growth) ? s.down : s.up)]}>
                {v}
              </Text>
            ))}
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  text: { fontSize: 13.5, lineHeight: 19, color: Maple.navy },
  strong: { fontSize: 13.5, lineHeight: 19, fontWeight: '700', color: Maple.navy },
  quiet: { fontSize: 13, lineHeight: 19, color: Maple.secondary },
  up: { color: Growth.rise },
  down: { color: Growth.amberText },
  health: { gap: 2, paddingVertical: Space.xs },
  country: { borderTopWidth: 1, borderTopColor: Maple.border },
  countryRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 44 },
  hover: { backgroundColor: Maple.blueSoft },
  districts: { gap: 6, paddingBottom: Space.sm },
  district: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  place: { width: 96 },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: Growth.track, overflow: 'hidden' },
  bar: { height: 8, borderRadius: 4, backgroundColor: Growth.demand },
  figure: { width: 50, textAlign: 'right' },
  schools: { width: 78, textAlign: 'right' },
  head: { marginTop: Space.xs, backgroundColor: Growth.head },
  compare: { flexDirection: 'row', alignItems: 'center', minHeight: 38, gap: 4, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: Maple.border },
  market: { flex: 1.25 },
  cell: { flex: 1, textAlign: 'right' },
});
