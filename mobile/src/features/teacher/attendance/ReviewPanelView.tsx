import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Maple } from '@/constants/maple';
import { BLUE, BODY, INK, MUTED } from '@/features/teacher/frame/TeacherParts';

import type { PanelAction, PanelTable, ReviewPanel } from './review-panels';

export function SmallButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" style={styles.button} onPress={onPress}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

/** The first column takes the room its words need; the others share the rest. */
const share = (i: number, of: number) => ({ flex: i === 0 ? Math.max(1.6, 5 - of) : 1 });

function Table({ t, phone }: { t: PanelTable; phone: boolean }) {
  const text = phone ? styles.phoneText : null;
  return (
    <View role="table">
      <View style={[styles.row, styles.head]} role="row">
        {t.columns.map((c, i) => (
          <Text key={c} role="columnheader" style={[styles.th, text, share(i, t.columns.length)]}>
            {c}
          </Text>
        ))}
      </View>
      {t.rows.map((cells, n) => (
        <View key={`${cells[0]}-${n}`} style={styles.row} role="row">
          {cells.map((c, i) => (
            <Text key={t.columns[i]} role="cell" style={[styles.td, i === 0 && styles.first, text, share(i, cells.length)]}>
              {c}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

interface Props {
  panel: ReviewPanel;
  /** What the class left has been asked for and hasn't come. */
  waiting: boolean;
  failed?: boolean;
  onRetry?: () => void;
  onAct: (does: PanelAction) => void;
  phone: boolean;
}

/** One part of a class's review, in the card the register sits in. */
export function ReviewPanelView({ panel, waiting, failed = false, onRetry, onAct, phone }: Props) {
  const { action } = panel;
  const body = phone ? styles.phoneText : null;
  return (
    <View style={styles.panel}>
      <View style={styles.titleRow}>
        <View style={styles.grow}>
          <Text style={styles.title} accessibilityRole="header">
            {panel.title}
          </Text>
          <Text style={[styles.note, body]}>{panel.note}</Text>
        </View>
        {panel.pill && !waiting ? <Text style={[styles.pill, body]}>{panel.pill}</Text> : null}
      </View>
      {waiting ? (
        <>
          <Text style={[styles.note, body]} accessibilityLiveRegion="polite">
            {failed ? 'This part of the class could not be loaded.' : 'Loading…'}
          </Text>
          {failed && onRetry ? <SmallButton label="Try again" onPress={onRetry} /> : null}
        </>
      ) : (
        <>
          {panel.tables.map((t) => (
            <Table key={t.columns[0]} t={t} phone={phone} />
          ))}
          {panel.says ? <Text style={[styles.note, body]}>{panel.says}</Text> : null}
          {action ? <SmallButton label={action.label} onPress={() => onAct(action.does)} /> : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 18, gap: 14 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1, gap: 2, minWidth: 0 },
  title: { fontSize: 16.5, lineHeight: 22, fontWeight: '800', color: INK },
  note: { fontSize: 12.5, lineHeight: 18, color: MUTED },
  pill: { fontSize: 11.5, fontWeight: '600', color: BODY, backgroundColor: Maple.blueSelected, borderRadius: 6, overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: Maple.border },
  head: { backgroundColor: Maple.blueSoft, borderBottomWidth: 0 },
  th: { fontSize: 12, lineHeight: 17, fontWeight: '700', color: INK, minWidth: 0 },
  td: { fontSize: 12.5, lineHeight: 18, color: BODY, minWidth: 0 },
  first: { fontWeight: '700', color: INK },
  phoneText: { fontSize: 15, lineHeight: 21 },
  button: { minHeight: 34, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.surface, paddingHorizontal: 12, paddingVertical: 7 },
  buttonText: { fontSize: 12.5, fontWeight: '600', color: BLUE },
});
