/**
 * The papers on Past Papers (/learn/past-papers): the design's table on a desktop (paper, board, year,
 * paper number, duration, marks and Start Practice) and its cards on a phone. Downloads, bookmarks and
 * the "…" menu are left out: Maple keeps no saved papers, and offline copies are Premium's, not built yet.
 */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, Tap } from '@/components/ui';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { duration, type PastPaperRow } from './past-papers';

interface ListProps {
  rows: readonly PastPaperRow[];
  onStart: (row: PastPaperRow) => void;
}

const titleOf = (r: PastPaperRow) => `${r.exam} ${r.subject} ${r.year}`;

function DocTile() {
  return (
    <View style={styles.tile}>
      <Icon name="doc" size={IconSize.section} color={Maple.blue} />
    </View>
  );
}

function Fact({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.fact}>
      <Icon name={icon} size={IconSize.inline} color={Maple.body} />
      <Text style={styles.factText}>{text}</Text>
    </View>
  );
}

/** Column widths, shared by the header and every row so they line up. */
const COLUMNS = { paper: 3, board: 1, year: 0.8, which: 1, time: 1.2, marks: 0.9, actions: 1.5 } as const;
const HEADS: readonly [keyof typeof COLUMNS, string][] = [
  ['paper', 'Past Paper'],
  ['board', 'Board'],
  ['year', 'Year'],
  ['which', 'Paper'],
  ['time', 'Duration'],
  ['marks', 'Marks'],
  ['actions', 'Actions'],
];

export function PaperTable({ rows, onStart }: ListProps) {
  return (
    <View style={styles.tableCard}>
      <View style={styles.headRow}>
        {HEADS.map(([key, label]) => (
          <Text key={key} style={[styles.head, { flex: COLUMNS[key] }]}>
            {label}
          </Text>
        ))}
      </View>
      {rows.map((r, i) => (
        <View key={r.id} style={[styles.row, i > 0 && styles.rowRule]}>
          <View style={[styles.cell, styles.paperCell, { flex: COLUMNS.paper }]}>
            <DocTile />
            <View style={styles.shrink}>
              <Text style={styles.title} numberOfLines={1}>
                {titleOf(r)}
              </Text>
              <Text style={styles.subject}>{r.subject}</Text>
            </View>
          </View>
          <View style={[styles.cell, { flex: COLUMNS.board }]}>
            <Badge label={r.board} tone="accent" />
          </View>
          <Text style={[styles.cellText, { flex: COLUMNS.year }]}>{r.year}</Text>
          <Text style={[styles.cellText, { flex: COLUMNS.which }]}>{r.paper}</Text>
          <View style={[styles.cell, { flex: COLUMNS.time }]}>
            <Fact icon="clock" text={duration(r.minutes)} />
          </View>
          <View style={[styles.cell, { flex: COLUMNS.marks }]}>
            <Fact icon="layers" text={String(r.marks)} />
          </View>
          <View style={[styles.cell, { flex: COLUMNS.actions }]}>
            <Button label="Start Practice" icon="play" compact onPress={() => onStart(r)} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function PaperCards({ rows, onStart }: ListProps) {
  return (
    <View style={styles.cards}>
      {rows.map((r) => (
        <View key={r.id} style={styles.card}>
          <Tap onPress={() => onStart(r)} role="link" label={titleOf(r)} hint="Opens the paper in the exam simulator" style={styles.cardTop}>
            <DocTile />
            <View style={styles.grow}>
              <Text style={styles.title}>{titleOf(r)}</Text>
              <View style={styles.tags}>
                <Text style={styles.subject}>{r.subject}</Text>
                <Badge label={r.board} tone="accent" />
                <Badge label={String(r.year)} />
              </View>
            </View>
            <Icon name="chevronRight" size={IconSize.standard} color={Maple.secondary} />
          </Tap>
          <View style={styles.facts}>
            <View style={styles.factCell}>
              <Fact icon="doc" text={r.paper} />
            </View>
            <View style={[styles.factCell, styles.factRule]}>
              <Fact icon="clock" text={duration(r.minutes)} />
            </View>
            <View style={[styles.factCell, styles.factRule]}>
              <Fact icon="layers" text={String(r.marks)} />
            </View>
          </View>
          <Button label="Start Practice" icon="play" block onPress={() => onStart(r)} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  factText: { ...TypeScale.label, color: Maple.navy },
  tableCard: { padding: Space.md, borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.sm, paddingVertical: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.subtle },
  head: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.sm, paddingVertical: Space.sm },
  rowRule: { borderTopWidth: 1, borderTopColor: Maple.border },
  cell: { flexDirection: 'row', alignItems: 'center' },
  paperCell: { gap: Space.sm },
  cellText: { ...TypeScale.bodySecondary, color: Maple.navy },
  shrink: { flexShrink: 1 },
  grow: { flex: 1, gap: Space.xxs },
  title: { ...TypeScale.cardTitle, color: Maple.navy },
  subject: { ...TypeScale.bodySecondary, color: Maple.secondary },
  cards: { gap: Space.sm },
  card: { gap: Space.sm, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingBottom: Space.sm, borderBottomWidth: 1, borderBottomColor: Maple.border },
  tags: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs },
  facts: { flexDirection: 'row', alignItems: 'center' },
  factCell: { flex: 1, alignItems: 'center' },
  factRule: { borderLeftWidth: 1, borderLeftColor: Maple.border },
});
