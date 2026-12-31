/** The situation the activity sets, with its table of facts; and the same table drawn narrow beside Part 2. */
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Image } from '@/components/picture';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';

import { type ActivitySource, type ActivityView, cellText, type SituationTable } from './activity-page';
import { ui } from './page-style';
import { LinkButton, PageCard } from './parts';

function Table({ table, short = false }: { table: SituationTable; short?: boolean }) {
  return (
    <View style={styles.table} accessibilityRole="summary" accessibilityLabel={table.title}>
      <View style={[styles.tr, styles.headRow]}>
        <Text style={[styles.rowHead, styles.th, styles.middle, short && styles.cellShort]}>{short ? 'Item' : table.title}</Text>
        {table.columns.map((c) => (
          <View key={c.label} style={[styles.cell, styles.colHead, short && styles.cellShort]}>
            {c.picture ? <Image source={c.picture} decorative style={short ? styles.pictureShort : styles.picture} contentFit="contain" /> : null}
            <Text style={styles.th}>{c.label}</Text>
          </View>
        ))}
      </View>
      {table.rows.map((row) => (
        <View key={row.label} style={[styles.tr, styles.rowLine]}>
          <Text style={[styles.rowHead, styles.td, short && styles.cellShort]}>{short ? row.short || row.label : row.label}</Text>
          {row.cells.map((cell, i) => (
            <Text key={i} style={[styles.cell, styles.td, styles.figure, short && styles.cellShort]}>
              {cellText(cell, short)}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

/** One thing the task needs, under its own heading; nothing where the activity leaves it out. */
function Needed({ title, text }: { title: string; text: string }) {
  if (!text.trim()) return null;
  return (
    <View style={ui.stackTight}>
      <Text style={ui.label}>{title}</Text>
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

/** The book to read or the video to watch, and which part of it. A preview, or one gone from the library, shows its name alone. */
function Source({ source: { kind, part, resource } }: { source: ActivitySource }) {
  const book = kind === 'book';
  return (
    <View style={ui.stackTight}>
      <Text style={ui.label}>{book ? 'What to read' : 'What to watch'}</Text>
      {resource.href ? (
        <LinkButton label={resource.title} says={`Open the ${kind} ${resource.title}`} icon={book ? 'book' : 'video'} lead onPress={() => router.push(resource.href as never)} />
      ) : (
        <Text style={styles.text}>{resource.title}</Text>
      )}
      {part ? <Text style={styles.text}>{part.charAt(0).toUpperCase() + part.slice(1)}</Text> : null}
    </View>
  );
}

export function SituationCard({ view }: { view: ActivityView }) {
  const { text, table, given, output, materials, source } = view.situation;
  return (
    <PageCard title="The situation" icon="doc" wide>
      <Text style={styles.text}>{text}</Text>
      {source ? <Source source={source} /> : null}
      {table ? <Table table={table} /> : null}
      <Needed title="What you are given" text={given} />
      <Needed title="What to hand in" text={output} />
      <Needed title="What you need" text={materials} />
    </PageCard>
  );
}

/** The figures as they were before the second part changed one, to keep beside it. */
export function OriginalDetailsCard({ table, note }: { table: SituationTable; note: string }) {
  return (
    <PageCard title={`Original ${table.title.toLowerCase()}`}>
      <Table table={table} short />
      {note ? <Text style={[ui.quiet, styles.note]}>{note}</Text> : null}
    </PageCard>
  );
}

const styles = StyleSheet.create({
  text: { ...TypeScale.body, color: Maple.navy },
  table: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'stretch' },
  middle: { alignSelf: 'center' },
  headRow: { backgroundColor: Maple.blueSoft },
  rowLine: { borderTopWidth: 1, borderTopColor: Maple.border },
  rowHead: { flex: 1.2, paddingHorizontal: Space.md, paddingVertical: Space.sm },
  cell: { flex: 1, paddingHorizontal: Space.sm, paddingVertical: Space.sm, borderLeftWidth: 1, borderLeftColor: Maple.border },
  cellShort: { paddingHorizontal: Space.xs, paddingVertical: Space.xs },
  colHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: Space.xs },
  th: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  td: { ...TypeScale.bodySecondary, color: Maple.navy },
  figure: { textAlign: 'center' },
  picture: { width: 64, height: 36 },
  pictureShort: { width: 36, height: 22 },
  note: { fontStyle: 'italic' },
});
