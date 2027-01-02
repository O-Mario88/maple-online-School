import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Card, Screen, useShell } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { countOf } from '@/lib/plural';

import type { WeekLine, WeekView } from './week-data';

/** `whole`: the values are short, such as marks, and never break across lines. */
function Lines({ rows, whole = false }: { rows: readonly WeekLine[]; whole?: boolean }) {
  return (
    <View>
      {rows.map((r, i) => (
        <View key={`${r.label}-${i}`} style={[styles.line, i > 0 && styles.ruled]}>
          <Text style={styles.label}>{r.label}</Text>
          <Text style={[styles.value, whole && styles.whole]}>{r.value}</Text>
        </View>
      ))}
    </View>
  );
}

const SHOWN_FIRST = 5;

/** The week's marked work, one piece to a row: the newest few, then all of it. */
function Marked({ rows }: { rows: readonly WeekLine[] }) {
  const [all, setAll] = useState(false);
  if (rows.length === 0) return <View style={styles.ruled}><Lines rows={[{ label: 'Marked this week', value: 'Nothing marked' }]} /></View>;
  const more = !all && rows.length > SHOWN_FIRST;
  return (
    <View style={[styles.ruled, styles.marked]}>
      <View style={styles.markedHead}>
        <Text role="heading" aria-level={3} style={styles.markedTitle}>Marked this week</Text>
        <Text style={styles.count}>{countOf(rows.length, 'piece of work', 'pieces of work')}</Text>
      </View>
      <Lines whole rows={more ? rows.slice(0, SHOWN_FIRST) : rows} />
      {more ? (
        <Pressable accessibilityRole="button" style={({ hovered }) => [styles.ruled, styles.showAll, hovered && styles.hover]} onPress={() => setAll(true)}>
          <Text style={styles.open}>{`Show all ${rows.length}`}</Text>
        </Pressable>
      ) : null}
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
            <View>
              <Lines rows={view.learning} />
              {/* Keyed by the week, so another week starts at its newest five again. */}
              <Marked key={view.subtitle} rows={view.marked} />
            </View>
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
  whole: { flexShrink: 0 },
  value: { flexShrink: 1, fontSize: 15, lineHeight: 21, fontWeight: '700', color: Maple.navy, textAlign: 'right' },
  open: { fontSize: 15, fontWeight: '700', color: Maple.blue },
  marked: { paddingTop: 12 },
  markedHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, minHeight: 32 },
  markedTitle: { flexShrink: 1, fontSize: 16, lineHeight: 22, fontWeight: '700', color: Maple.navy },
  count: { fontSize: 14, lineHeight: 20, color: Maple.muted },
  showAll: { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
});
