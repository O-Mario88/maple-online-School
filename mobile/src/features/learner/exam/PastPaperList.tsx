/**
 * The papers on Past Papers (/learn/past-papers): the design's table on a desktop (paper, board, year,
 * paper number, duration, marks, Start Practice (Open Paper for one a teacher uploaded) and the bookmark) and its cards on a phone (the subject's
 * icon, the bookmark, board and year, then Paper, Time and Marks). Downloads and the "…" menu are left
 * out: offline copies are Premium's, not built yet, and the menu would hold nothing else.
 */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, IconButton, Tap } from '@/components/ui';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { duration, type PastPaperRow, startLabel, subjectIcon } from './past-papers';

interface ListProps {
  rows: readonly PastPaperRow[];
  onStart: (row: PastPaperRow) => void;
  /** Saves the paper, or unsaves a saved one. */
  onSave: (row: PastPaperRow) => void;
}

const TILE = 48;
const titleOf = (r: PastPaperRow) => `${r.exam} ${r.subject} ${r.year}`;

function SubjectTile({ subject }: { subject: string }) {
  return (
    <View style={styles.tile}>
      <Icon name={subjectIcon(subject)} size={IconSize.section} color={Maple.blue} />
    </View>
  );
}

function Bookmark({ r, onSave }: { r: PastPaperRow; onSave: (row: PastPaperRow) => void }) {
  return (
    <IconButton
      icon={r.saved ? 'bookmarkOn' : 'bookmark'}
      label={r.saved ? `Remove ${titleOf(r)} from saved papers` : `Save ${titleOf(r)}`}
      variant={r.saved ? 'outline' : 'plain'}
      onPress={() => onSave(r)}
    />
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

/** A phone card's fact: its name over its value, as the design labels Paper, Time and Marks. */
function Labelled({ icon, label, value, ruled }: { icon: IconName; label: string; value: string; ruled?: boolean }) {
  return (
    <View style={[styles.labelled, ruled && styles.factRule]}>
      <Icon name={icon} size={IconSize.standard} color={Maple.blue} />
      <View>
        <Text style={styles.factLabel}>{label}</Text>
        <Text style={styles.factText}>{value}</Text>
      </View>
    </View>
  );
}

const START_WIDTH = 141;
/** Column widths, shared by the header and every row so they line up. */
const COLUMNS = { paper: 3.2, board: 0.9, year: 0.7, which: 0.9, time: 1.1, marks: 0.7, actions: 2.3 } as const;
const HEADS: readonly [keyof typeof COLUMNS, string][] = [
  ['paper', 'Past Paper'],
  ['board', 'Board'],
  ['year', 'Year'],
  ['which', 'Paper'],
  ['time', 'Duration'],
  ['marks', 'Marks'],
  ['actions', 'Actions'],
];

export function PaperTable({ rows, onStart, onSave }: ListProps) {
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
            <SubjectTile subject={r.subject} />
            <View style={styles.shrink}>
              <Text style={styles.title} numberOfLines={1}>
                {titleOf(r)}
              </Text>
              <View style={styles.subjectLine}>
                <Text style={styles.subject}>{r.subject}</Text>
                {r.kind ? <Badge label={r.kind} /> : null}
              </View>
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
          <View style={[styles.cell, styles.actions, { flex: COLUMNS.actions }]}>
            <View style={r.uploaded === undefined ? null : styles.open}>
              <Button label={startLabel(r)} icon={r.uploaded === undefined ? 'play' : 'doc'} compact onPress={() => onStart(r)} />
            </View>
            <Bookmark r={r} onSave={onSave} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function PaperCards({ rows, onStart, onSave }: ListProps) {
  return (
    <View style={styles.cards}>
      {rows.map((r) => (
        <View key={r.id} style={styles.card}>
          <View style={styles.cardTop}>
            <Tap onPress={() => onStart(r)} role="link" hint={r.uploaded === undefined ? 'Opens the paper in the exam simulator' : 'Opens the paper your teacher added'} style={styles.cardLink}>
              <SubjectTile subject={r.subject} />
              <View style={styles.grow}>
                <Text style={styles.title}>{titleOf(r)}</Text>
                <View style={styles.tags}>
                  <Badge label={r.board} tone="accent" />
                  <Badge label={String(r.year)} />
                  {r.kind ? <Badge label={r.kind} /> : null}
                </View>
              </View>
            </Tap>
            <Bookmark r={r} onSave={onSave} />
          </View>
          <View style={styles.facts}>
            <Labelled icon="doc" label="Paper" value={r.paper} />
            <Labelled icon="clock" label="Time" value={duration(r.minutes)} ruled />
            <Labelled icon="layers" label="Marks" value={String(r.marks)} ruled />
          </View>
          <Button label={startLabel(r)} icon={r.uploaded === undefined ? 'play' : 'doc'} block onPress={() => onStart(r)} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { width: TILE, height: TILE, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  factText: { ...TypeScale.label, color: Maple.navy },
  factLabel: { ...TypeScale.meta, color: Maple.secondary },
  tableCard: { padding: Space.md, borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.sm, paddingVertical: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.subtle },
  head: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.sm, paddingVertical: Space.sm },
  rowRule: { borderTopWidth: 1, borderTopColor: Maple.border },
  cell: { flexDirection: 'row', alignItems: 'center' },
  paperCell: { gap: Space.sm },
  actions: { gap: Space.xs },
  // As wide as Start Practice, so the bookmarks stay in one line.
  open: { width: START_WIDTH },
  cellText: { ...TypeScale.bodySecondary, color: Maple.navy },
  shrink: { flexShrink: 1 },
  grow: { flex: 1, gap: Space.xxs },
  title: { ...TypeScale.cardTitle, color: Maple.navy },
  subject: { ...TypeScale.bodySecondary, color: Maple.secondary },
  subjectLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs },
  cards: { gap: Space.sm },
  card: { gap: Space.sm, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs, paddingBottom: Space.sm, borderBottomWidth: 1, borderBottomColor: Maple.border },
  cardLink: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  tags: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs },
  facts: { flexDirection: 'row', alignItems: 'center' },
  labelled: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xs },
  factRule: { borderLeftWidth: 1, borderLeftColor: Maple.border },
});
