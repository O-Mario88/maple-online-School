import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Card, Screen, useShell } from '@/components/ui';
import { Maple } from '@/constants/maple';

import type { WeekLine, WeekView } from './week-data';

function Lines({ rows }: { rows: readonly WeekLine[] }) {
  return (
    <View>
      {rows.map((r, i) => (
        <View key={`${r.label}-${i}`} style={[styles.line, i > 0 && styles.ruled]}>
          <Text style={styles.label}>{r.label}</Text>
          <Text style={styles.value}>{r.value}</Text>
        </View>
      ))}
    </View>
  );
}

/** A parent's weekly summary: what the child did, what is ahead, and the weeks before. */
export function WeekPage({ view, onOpenWeek }: { view: WeekView; onOpenWeek: (from: string) => void }) {
  const { wide } = useShell();
  const actions = (
    <View style={styles.actions}>
      <Button label="See Academics" onPress={() => router.push('/family/academics')} />
      <Button label="Message a Teacher" variant="secondary" onPress={() => router.push('/messages')} />
    </View>
  );
  return (
    <Screen title={view.title} subtitle={view.subtitle} width="wide">
      <View style={wide ? styles.columns : styles.stack}>
        <View style={wide ? styles.column : null}>
          <Card title="Learning">
            <Lines rows={view.learning} />
            {view.comingUp ? null : actions}
          </Card>
        </View>
        {view.comingUp ? (
          <View style={wide ? styles.column : null}>
            <Card title="Coming up">
              {view.comingUp.length ? <Lines rows={view.comingUp} /> : <Text style={styles.label}>Nothing is due in the next seven days.</Text>}
              {actions}
            </Card>
          </View>
        ) : null}
      </View>
      <Card title={view.comingUp ? 'Earlier weeks' : 'Other weeks'}>
        <View role="list">
          {view.others.map((w, i) => (
            <View key={w.from} role="listitem">
              <Pressable style={({ hovered }) => [styles.line, i > 0 && styles.ruled, hovered && styles.hover]} onPress={() => onOpenWeek(w.from)} accessibilityRole="link">
                <Text style={styles.label}>{w.label}</Text>
                <Text style={styles.open}>Open</Text>
              </Pressable>
            </View>
          ))}
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  column: { flex: 1, minWidth: 0 },
  stack: { gap: 16 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, minHeight: 44, paddingVertical: 9 },
  ruled: { borderTopWidth: 1, borderColor: Maple.border },
  hover: { backgroundColor: Maple.blueSoft },
  label: { flexShrink: 1, fontSize: 15, lineHeight: 21, color: Maple.body },
  value: { flexShrink: 1, fontSize: 15, lineHeight: 21, fontWeight: '700', color: Maple.navy, textAlign: 'right' },
  open: { fontSize: 15, fontWeight: '700', color: Maple.blue },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
});
