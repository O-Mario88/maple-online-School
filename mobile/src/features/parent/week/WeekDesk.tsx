/**
 * The parent's week on a laptop, in the Accounting page's layout every page follows: the week's figures across the top,
 * the marked work as a table, and what is coming up in the rail with the two things a parent does next. The week is
 * chosen at the top right, so the weeks before no longer need a list of their own.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Card, PageColumns, Screen } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PickMenu } from '@/features/command/users-growth/PickMenu';
import { countOf } from '@/lib/plural';

import type { AheadLine, MarkedLine, WeekFigure, WeekView } from './week-data';

/** The table's rows before Show all. */
const SHOWN_FIRST = 8;

function Track({ share }: { share: number }) {
  return (
    <View style={st.track}>
      <View style={[st.fill, { width: `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%` }]} />
    </View>
  );
}

function Figure({ f }: { f: WeekFigure }) {
  return (
    <View style={st.figure}>
      <Text style={st.figureLabel}>{f.label}</Text>
      <Text style={st.figureValue}>{f.value}</Text>
      {f.share === undefined ? null : <Track share={f.share} />}
      <Text style={st.meta} numberOfLines={2}>
        {f.detail}
      </Text>
    </View>
  );
}

function MarkedTable({ rows }: { rows: readonly MarkedLine[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, SHOWN_FIRST);
  if (rows.length === 0) return <Text style={st.meta}>Nothing was marked this week.</Text>;
  return (
    <View role="table" accessibilityLabel="Marked this week">
      <View role="row" style={[st.row, st.head]}>
        {(['Work', 'Subject', 'Marked', 'Mark'] as const).map((h) => (
          <Text key={h} role="columnheader" style={[st.headText, st[h]]}>
            {h}
          </Text>
        ))}
      </View>
      {shown.map((m, i) => (
        <View key={`${m.label}-${i}`} role="row" style={[st.row, i > 0 && st.ruled]}>
          <Text role="cell" style={[st.work, st.Work]}>
            {m.label}
          </Text>
          <Text role="cell" style={[st.cell, st.Subject]}>
            {m.subject || '—'}
          </Text>
          <Text role="cell" style={[st.cell, st.Marked]}>
            {m.day}
          </Text>
          <View role="cell" style={[st.mark, st.Mark]}>
            <Text style={st.markText}>{m.value}</Text>
            <View style={st.markTrack}>
              <Track share={m.percent / 100} />
            </View>
            <Text style={st.percent}>{`${m.percent}%`}</Text>
          </View>
        </View>
      ))}
      {shown.length < rows.length ? (
        <Pressable accessibilityRole="button" style={({ hovered }) => [st.ruled, st.more, hovered && st.hover]} onPress={() => setAll(true)}>
          <Text style={st.moreText}>{`Show all ${rows.length}`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Ahead({ rows }: { rows: readonly AheadLine[] }) {
  if (rows.length === 0) return <Text style={st.meta}>Nothing is due in the next seven days.</Text>;
  return (
    <View style={st.list}>
      {rows.map((a, i) => (
        <View key={`${a.label}-${i}`} style={st.ahead}>
          <View style={st.date}>
            <Text style={st.dateDay}>{a.day}</Text>
            <Text style={st.dateNumber}>{a.date}</Text>
          </View>
          <View style={st.words}>
            <Text style={st.work}>{a.label}</Text>
            <Text style={st.meta}>{[a.detail, a.value].filter(Boolean).join(' · ')}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function WeekPicker({ view, onOpenWeek }: { view: WeekView; onOpenWeek: (from: string) => void }) {
  const label = view.weeks.find((w) => w.from === view.shown)?.label ?? '';
  return (
    <PickMenu label={`Week: ${label}`} picks={view.weeks.map((w) => ({ key: w.from, label: w.label }))} chosen={view.shown} onPick={onOpenWeek}>
      <View style={st.picker}>
        <Icon name="calendar" size={16} color={Maple.navy} />
        <Text style={st.pickerText}>{label}</Text>
        <Icon name="chevronDown" size={14} color={Maple.navy} />
      </View>
    </PickMenu>
  );
}

export function WeekDesk({ view, onOpenWeek }: { view: WeekView; onOpenWeek: (from: string) => void }) {
  return (
    <Screen title={view.title} subtitle={view.subtitle} width="wide" actions={<WeekPicker view={view} onOpenWeek={onOpenWeek} />}>
      <View style={st.figures}>
        {view.figures.map((f) => (
          <Figure key={f.label} f={f} />
        ))}
      </View>
      <PageColumns
        rail={
          <>
            {view.comingUp ? (
              <Card title="Coming up" subtitle="The next seven days">
                <Ahead rows={view.comingUp} />
              </Card>
            ) : null}
            <Card title="What next">
              <Button label="See Academics" block onPress={() => router.push('/family/academics')} />
              <Button label="Message a Teacher" variant="secondary" block onPress={() => router.push('/messages')} />
            </Card>
          </>
        }>
        {/* Keyed by the week, so another week starts at its newest again. */}
        <Card title="Marked this week" subtitle={view.marked.length ? `${countOf(view.marked.length, 'piece of work', 'pieces of work')}, newest first` : undefined}>
          <MarkedTable key={view.shown} rows={view.marked} />
        </Card>
      </PageColumns>
    </Screen>
  );
}

const st = StyleSheet.create({
  figures: { flexDirection: 'row', gap: Space.md },
  figure: { flex: 1, minWidth: 0, gap: 6, padding: Space.lg, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  figureLabel: { ...TypeScale.meta, fontWeight: '600', color: Maple.secondary },
  figureValue: { fontSize: 26, lineHeight: 32, fontWeight: '700', color: Maple.navy, fontVariant: ['tabular-nums'] },
  meta: { ...TypeScale.meta, color: Maple.secondary },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: Maple.blueSelected },
  fill: { height: 6, borderRadius: 3, backgroundColor: Maple.blue },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 52, paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  head: { minHeight: 38, borderRadius: Radii.control, backgroundColor: Maple.blueSelected },
  headText: { ...TypeScale.meta, fontWeight: '700', color: Maple.navy },
  ruled: { borderTopWidth: 1, borderTopColor: Maple.border },
  Work: { flex: 5, minWidth: 0 },
  Subject: { flex: 3, minWidth: 0 },
  Marked: { width: 92 },
  Mark: { width: 218 },
  work: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  cell: { ...TypeScale.bodySecondary, color: Maple.body },
  mark: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  markText: { ...TypeScale.label, width: 62, fontWeight: '700', color: Maple.navy, fontVariant: ['tabular-nums'] },
  markTrack: { flex: 1 },
  percent: { ...TypeScale.meta, width: 40, textAlign: 'right', color: Maple.body, fontVariant: ['tabular-nums'] },
  more: { minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  moreText: { ...TypeScale.label, fontWeight: '700', color: Maple.blue },
  hover: { backgroundColor: Maple.blueSoft },
  list: { gap: Space.md },
  ahead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  date: { width: 48, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
  dateDay: { ...TypeScale.meta, fontSize: 12, lineHeight: 15, color: Maple.secondary },
  dateNumber: { fontSize: 18, lineHeight: 22, fontWeight: '700', color: Maple.navy },
  words: { flex: 1, minWidth: 0, gap: 2 },
  picker: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: 14, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  pickerText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
});
