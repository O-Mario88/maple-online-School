/** Every attempt at the work on the page, how late the open one was and what the learner planned before starting (approved by Edwin, 31 December 2026). */
import { StyleSheet, Text, View } from 'react-native';

import { Badge, Tap, Type } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { lateBy } from '@/lib/work/late';

import type { Attempt } from './grading-data';

interface AttemptsCardProps {
  readonly attempts: readonly Attempt[];
  readonly open: Attempt;
  readonly onOpen: (number: number) => void;
}

export function AttemptsCard({ attempts, open, onOpen }: AttemptsCardProps) {
  const late = lateBy(open.lateSeconds);
  const planned = [
    ['What the task asks', open.understanding],
    ['Plan', open.plan],
  ].filter(([, said]) => said.trim());
  if (attempts.length < 2 && !late && planned.length === 0) return null;
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        {attempts.length > 1 ? (
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Attempts">
            {attempts.map((a, i) => {
              const on = a.number === open.number;
              return (
                <Tap key={a.number} role="radio" checked={on} onPress={() => onOpen(a.number)} style={[styles.chip, on && styles.chipOn]} hoverStyle={on ? undefined : styles.chipHover}>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{`Attempt ${a.number}${i === attempts.length - 1 ? ' · newest' : ''}`}</Text>
                </Tap>
              );
            })}
          </View>
        ) : null}
        {late ? <Badge label={`Late, ${late} after it was due`} tone="warning" /> : null}
      </View>
      {planned.length > 0 ? (
        <View style={[styles.planned, (attempts.length > 1 || late !== '') && styles.under]}>
          <Type role="label">Before starting</Type>
          {planned.map(([name, said]) => (
            <Type key={name} role="meta">{`${name}: ${said.trim()}`}</Type>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: Space.sm, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  chip: { minHeight: ControlHeight.compact, justifyContent: 'center', paddingHorizontal: Space.sm, borderRadius: Radii.pill, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  chipOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  chipHover: { backgroundColor: Maple.blueSoft },
  chipText: { ...TypeScale.meta, fontWeight: '600', color: Maple.navy },
  chipTextOn: { color: Maple.white },
  planned: { gap: Space.xxs },
  under: { paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
});
