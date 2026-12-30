/** The learning outcomes a mark is evidence on, with the level its marks show, before the teacher saves it. */
import { StyleSheet, View } from 'react-native';

import { Badge, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import type { Identifier } from '@/lib/cbc';

import type { OutcomeLevel } from './grading-data';

const TONES = { 1: 'warning', 2: 'neutral', 3: 'good' } as const satisfies Record<Identifier['id'], string>;

export function CountsTowards({ levels, scored }: { levels: readonly OutcomeLevel[]; scored: boolean }) {
  if (levels.length === 0) return null;
  return (
    <View style={styles.card}>
      <Type role="label">Counts towards</Type>
      {levels.map((l, i) => (
        <View key={l.id} style={[styles.row, i > 0 && styles.line]}>
          <View style={styles.words}>
            <Type role="body">{l.text}</Type>
            <Type role="meta">{`${l.criteria.map((c) => c.title).join(' and ')}, ${scored ? `${l.marks} of ${l.max}` : `out of ${l.max}`}`}</Type>
          </View>
          {scored ? <Badge label={l.level.label} tone={TONES[l.level.id]} /> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: Space.sm, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, gap: Space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingVertical: Space.xs },
  line: { borderTopWidth: 1, borderTopColor: Maple.border },
  words: { flex: 1, minWidth: 0 },
});
