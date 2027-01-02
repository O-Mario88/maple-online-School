/** The small pieces the results tabs on Students share: a filter's box, a result's bar, and what Maple suggests. */
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Card, ErrorText, Loading } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PickMenu } from '@/features/command/users-growth/PickMenu';
import { type Band, BAND_LOOK, bandOf } from '@/lib/bands';

import type { Choice } from './results-data';

export function FilterBox({ label, choices, chosen, onPick }: { label: string; choices: readonly Choice[]; chosen: string; onPick: (key: string) => void }) {
  const shown = choices.find((c) => c.key === chosen)?.label ?? choices[0]?.label ?? '';
  return (
    <View style={st.filter}>
      <PickMenu label={`${label}: ${shown}`} picks={choices} chosen={chosen} onPick={onPick}>
        <BoxFace words={shown} />
      </PickMenu>
    </View>
  );
}

export function BoxFace({ words }: { words: string }) {
  return (
    <View style={st.box}>
      <Text style={st.boxText} numberOfLines={1}>
        {words}
      </Text>
      <Icon name="chevronDown" size={15} color={Maple.navy} />
    </View>
  );
}

export const TABLE_ROW = { flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 62, paddingHorizontal: Space.sm, paddingVertical: Space.xs } as const;

export const filterSlot = { flexGrow: 1, flexShrink: 1, flexBasis: 150, minWidth: 140, maxWidth: 220 } as const;

/** A percentage and its bar, in its band's colour; a dash where nobody was marked. */
export function ScoreBar({ percent }: { percent: number | null }) {
  const look = BAND_LOOK[bandOf(percent)];
  return (
    <View style={st.score}>
      <Text style={st.percent}>{percent === null ? '—' : `${percent}%`}</Text>
      <View style={st.track}>
        <View style={[st.fill, { width: `${percent ?? 0}%`, backgroundColor: look.bar }]} />
      </View>
    </View>
  );
}

/** What Maple suggests, in words as well as colour. */
export function BandPill({ band, check = false, says }: { band: Band; check?: boolean; says?: string }) {
  const look = check ? { ...BAND_LOOK.practice, says: 'Check this question first' } : BAND_LOOK[band];
  return (
    <View style={[st.pill, { backgroundColor: look.soft }]}>
      <Text style={[st.pillText, { color: look.ink }]}>{says ?? look.says}</Text>
    </View>
  );
}

export function Tile({ label, value, wide }: { label: string; value: ReactNode; wide: boolean }) {
  return (
    <View style={[st.tile, wide ? st.tileWide : st.tilePhone]}>
      <Text style={st.tileLabel}>{label}</Text>
      <Text style={st.tileValue}>{value}</Text>
    </View>
  );
}

export function Head({ cells, table = false }: { cells: readonly { words: string; style: object }[]; table?: boolean }) {
  return (
    <View style={[TABLE_ROW, st.head]} role={table ? 'row' : undefined}>
      {cells.map((c) => (
        <Text key={c.words} role={table ? 'columnheader' : undefined} style={[st.headText, c.style]}>
          {c.words}
        </Text>
      ))}
    </View>
  );
}

/** What a read has answered so far. */
export interface Reading<T> {
  readonly data: T | null;
  readonly error: string | null;
  readonly onRetry: () => void;
}

export function Waiting({ reading, label, onBack, backWords = 'All assessments' }: { reading: Reading<unknown>; label: string; onBack?: () => void; backWords?: string }) {
  return (
    <Card>
      {reading.error ? (
        <>
          <ErrorText message={reading.error} />
          <View style={st.buttons}>
            <Button label="Try again" variant="secondary" onPress={reading.onRetry} />
            {onBack ? <Button label={backWords} variant="secondary" onPress={onBack} /> : null}
          </View>
        </>
      ) : (
        <Loading label={label} />
      )}
    </Card>
  );
}

const st = StyleSheet.create({
  head: { minHeight: 40, borderRadius: Radii.control, backgroundColor: Maple.blueSelected },
  headText: { ...TypeScale.meta, fontWeight: '700', color: Maple.navy },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  filter: filterSlot,
  box: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: 14, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  boxText: { ...TypeScale.label, flex: 1, fontWeight: '600', color: Maple.navy },
  score: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  percent: { ...TypeScale.label, width: 42, fontWeight: '700', color: Maple.navy, fontVariant: ['tabular-nums'] },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: Maple.blueSelected },
  fill: { height: 6, borderRadius: 3 },
  pill: { alignSelf: 'flex-start', paddingHorizontal: 11, paddingVertical: 4, borderRadius: Radii.pill },
  pillText: { ...TypeScale.meta, fontWeight: '700' },
  tile: { gap: 2, paddingHorizontal: Space.sm, paddingVertical: Space.sm, borderRadius: Radii.tile, backgroundColor: Maple.canvas },
  tileWide: { flex: 1, minWidth: 0 },
  tilePhone: { flexGrow: 1, flexShrink: 1, flexBasis: 90, minWidth: 90 },
  tileLabel: { ...TypeScale.meta, color: Maple.secondary },
  tileValue: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: Maple.navy, fontVariant: ['tabular-nums'] },
});
