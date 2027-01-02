/**
 * The What helps tab on Students, as Edwin approved it on 2 January 2027, for teachers only: each kind of study with the
 * marks before and after it. No learner is named or labelled by how they learn.
 */
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card, EmptyState, useShell } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { countOf } from '@/lib/plural';

import { FilterRow } from './FilterRow';
import { changeWords, compared, type Compared, FROM_LEARNERS, type Help, helpLine, helpName } from './helps-data';
import { Head, type Reading, TABLE_ROW, Waiting } from './parts';
import { type Choice, type Filters, NO_FILTERS, type Results, termChoices } from './results-data';

interface ViewProps {
  readonly classes: Results['classes'];
  readonly terms: Results['terms'];
  readonly topics: readonly Choice[];
  readonly kinds: Reading<readonly Help[]>;
  readonly filters: Filters;
  readonly onFilters: (f: Filters) => void;
}

const inkOf = (change: number): string => (change > 0 ? Maple.successText : change < 0 ? Maple.errorText : Maple.secondary);

/** From the mark before to the mark after, on a line of a hundred. */
function Span({ h }: { h: Compared }) {
  const from = Math.min(h.before, h.after);
  return (
    <View style={st.track} aria-hidden>
      <View style={[st.fill, { left: `${from}%`, width: `${Math.max(Math.abs(h.change), 1)}%`, backgroundColor: inkOf(h.change) }]} />
    </View>
  );
}

const Few = () => <Text style={st.under}>{`Too few to compare. ${FROM_LEARNERS}`}</Text>;

function HelpRow({ h, first }: { h: Help; first: boolean }) {
  return (
    <View style={[TABLE_ROW, !first && st.ruled]} accessible accessibilityLabel={helpLine(h)}>
      <Text style={[st.title, st.wKind]}>{helpName(h)}</Text>
      <Text style={[st.cell, st.wWho]}>{h.learners}</Text>
      {compared(h) ? (
        <>
          <Text style={[st.cell, st.wMark]}>{`${h.before}%`}</Text>
          <Text style={[st.cell, st.wMark]}>{`${h.after}%`}</Text>
          <Text style={[st.change, st.wChange, { color: inkOf(h.change) }]}>{changeWords(h.change)}</Text>
          <Span h={h} />
        </>
      ) : (
        <View style={st.wFew}>
          <Few />
        </View>
      )}
    </View>
  );
}

function HelpBlock({ h, first }: { h: Help; first: boolean }) {
  return (
    <View style={[st.block, !first && st.ruled]} accessible accessibilityLabel={helpLine(h)}>
      <View style={st.line}>
        <Text style={[st.title, st.grow]}>{helpName(h)}</Text>
        {compared(h) ? <Text style={[st.change, { color: inkOf(h.change) }]}>{changeWords(h.change)}</Text> : null}
      </View>
      <Text style={st.under}>{`${countOf(h.learners, 'learner')} checked${compared(h) ? ` · ${h.before}% before, ${h.after}% after` : ''}`}</Text>
      {compared(h) ? (
        <View style={st.spanRow}>
          <Span h={h} />
        </View>
      ) : (
        <Few />
      )}
    </View>
  );
}

const HEAD = [
  { words: 'Resource', style: { flex: 3, minWidth: 0 } },
  { words: 'Learners checked', style: { flex: 2, minWidth: 0 } },
  { words: 'Before', style: { width: 90 } },
  { words: 'After', style: { width: 90 } },
  { words: 'Change', style: { width: 110 } },
  { words: '', style: { flex: 3, minWidth: 0 } },
];

function Nothing({ filtered, onFilters }: { filtered: boolean; onFilters: (f: Filters) => void }) {
  return filtered ? (
    <EmptyState icon="chart" title="Nothing to compare with these filters" body="Choose another class, term or topic." action={<Button label="Clear the filters" variant="secondary" onPress={() => onFilters(NO_FILTERS)} />} />
  ) : (
    <EmptyState icon="chart" title="Nothing to compare yet" body="A kind of study is listed once learners finish what was set and are marked on the same outcome again." />
  );
}

export function HelpsView({ classes, terms, topics, kinds, filters, onFilters }: ViewProps) {
  const { wide } = useShell();
  if (!kinds.data) return <Waiting reading={kinds} label="Loading the marks before and after study" />;
  const some = kinds.data.length > 0;
  const Row = wide ? HelpRow : HelpBlock;
  // A filter the other tabs use, such as a stage, says nothing here.
  const filtered = [filters.group, filters.subject, filters.term, filters.topic].some((v) => v !== '');
  return (
    <>
      <FilterRow classes={classes} third={{ key: 'term', label: 'Term', choices: termChoices(terms) }} filters={filters} onFilters={onFilters} more={[{ key: 'topic', label: 'Topic', choices: topics }]} />
      <View>
        <Card title="After using each kind of resource" subtitle="Marked work on the same outcome, before the study and after it.">
          {some ? (
            <View>
              {wide ? <Head cells={HEAD} /> : null}
              {kinds.data.map((h, i) => (
                <Row key={h.kind} h={h} first={i === 0} />
              ))}
            </View>
          ) : (
            <Nothing filtered={filtered} onFilters={onFilters} />
          )}
          {some ? (
            <View style={st.note}>
              <Text style={st.title}>Read this with care</Text>
              <Text style={st.cell}>These marks came after the study. That doesn’t prove the resource caused them: learners also had lessons, practice and time. When you set support, Maple puts what has gone well first and keeps offering other kinds too.</Text>
            </View>
          ) : null}
        </Card>
      </View>
    </>
  );
}

const st = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  ruled: { borderTopWidth: 1, borderTopColor: Maple.border },
  block: { gap: Space.xxs, paddingVertical: Space.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  wKind: { flex: 3, minWidth: 0 },
  wWho: { flex: 2, minWidth: 0 },
  wMark: { width: 90 },
  wChange: { width: 110 },
  // The room of the three marks and the line after them, so the columns before stay in place.
  wFew: { flexGrow: 3, flexShrink: 1, flexBasis: 90 + 90 + 110 + 3 * Space.md, minWidth: 240 },
  spanRow: { flexDirection: 'row', paddingTop: Space.xs },
  track: { flex: 3, minWidth: 0, height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: Maple.blueSelected },
  fill: { position: 'absolute', top: 0, height: 6, borderRadius: 3 },
  title: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  under: { ...TypeScale.meta, color: Maple.secondary },
  cell: { ...TypeScale.bodySecondary, color: Maple.body, fontVariant: ['tabular-nums'] },
  change: { ...TypeScale.label, fontWeight: '700', fontVariant: ['tabular-nums'] },
  note: { gap: 2, padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.canvas },
});
