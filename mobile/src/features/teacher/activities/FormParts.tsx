/**
 * Pieces Create Assignment's activity and project forms share: a labelled row of choices, and a list of short
 * written lines (an activity's steps, a project's objectives) a teacher adds to and removes from.
 */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ChipRow, Field, IconButton, Type } from '@/components/ui';
import { Spacing } from '@/constants/theme';

export function Pick({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Type role="label">{title}</Type>
      <ChipRow>{children}</ChipRow>
    </View>
  );
}

interface TextListProps {
  title: string;
  /** What each line is called: "Step" gives "Step 1", "Add a step", "Remove step 1". */
  item: string;
  lines: readonly string[];
  max: number;
  maxLength: number;
  onChange: (lines: string[]) => void;
}

export function TextList({ title, item, lines, max, maxLength, onChange }: TextListProps) {
  const lower = item.toLowerCase();
  return (
    <View style={styles.group}>
      <Type role="label">{title}</Type>
      {lines.map((t, i) => (
        <View key={i} style={styles.line}>
          <View style={styles.grow}>
            <Field label={`${item} ${i + 1}`} value={t} onChangeText={(v) => onChange(lines.map((x, j) => (j === i ? v : x)))} maxLength={maxLength} multiline />
          </View>
          {lines.length > 1 ? <IconButton icon="trash" label={`Remove ${lower} ${i + 1}`} onPress={() => onChange(lines.filter((_, j) => j !== i))} /> : null}
        </View>
      ))}
      {lines.length < max ? (
        <View style={styles.start}>
          <Button label={`Add ${/^[aeiou]/.test(lower) ? 'an' : 'a'} ${lower}`} variant="secondary" icon="plus" compact onPress={() => onChange([...lines, ''])} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  grow: { flex: 1 },
  start: { alignItems: 'flex-start' },
});
