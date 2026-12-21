/** The mark criterion by criterion, with what the teacher said of each, and the skills the work showed. */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { card } from '@/features/learner/work/work-style';
import { RACE } from '@/lib/cbc';
import { ICON_NAMES, type IconName } from '@/lib/icons';

import { type Criterion, type MarkedPageData, sharePercent } from './marked';
import { Words } from './Words';

const ICONS: Readonly<Record<string, IconName>> = { relevance: 'target', accuracy: 'calculator', coherence: 'layers', excellence: 'star' };
/** From this share up a criterion reads as done well (green); under it, as one to work on (amber). */
const STRONG = 80;

const skillIcon = (name: string): IconName => ICON_NAMES.find((n) => n === name) ?? 'check';

export function Points({ score, max }: Pick<Criterion, 'score' | 'max'>) {
  const strong = sharePercent(score, max) >= STRONG;
  return (
    <View style={[styles.points, strong ? styles.strong : styles.weak]}>
      <Text style={[styles.pointsText, { color: strong ? Maple.successText : Maple.warningText }]}>{`${score}/${max}`}</Text>
    </View>
  );
}

function Bar({ c }: { c: Criterion }) {
  const percent = sharePercent(c.score, c.max);
  return (
    <View style={styles.bar}>
      <View style={styles.track} accessibilityRole="progressbar" accessibilityLabel={c.label} accessibilityValue={{ min: 0, max: 100, now: percent }}>
        <View style={[styles.fill, { width: `${percent}%` }]} />
      </View>
      <Text style={styles.percent}>{`${percent}%`}</Text>
    </View>
  );
}

function Name({ c }: { c: Criterion }) {
  return (
    <View style={styles.name}>
      <Icon name={ICONS[c.key] ?? 'clipboard'} size={20} color={Maple.blue} />
      <Text style={styles.nameText}>{c.label}</Text>
    </View>
  );
}

function Table({ criteria, phone }: { criteria: readonly Criterion[]; phone: boolean }) {
  if (phone)
    return (
      <View style={styles.table}>
        {criteria.map((c, i) => (
          <View key={c.key} style={[styles.stack, i > 0 && card.line]}>
            <View style={styles.stackHead}>
              <Name c={c} />
              <Points score={c.score} max={c.max} />
            </View>
            <Bar c={c} />
            {c.note ? <Words text={c.note} style={card.text} /> : null}
          </View>
        ))}
      </View>
    );
  // A teacher who wrote no notes leaves the bars the room.
  const noted = criteria.some((c) => c.note);
  return (
    <View style={styles.table}>
      <View style={[styles.row, styles.headRow]}>
        <Text style={[styles.head, styles.colName]}>Criterion</Text>
        <Text style={[styles.head, styles.colScore]}>Score</Text>
        <Text style={[styles.head, styles.colBar]}>Progress</Text>
        {noted ? <Text style={[styles.head, styles.colNote]}>Teacher’s note</Text> : null}
      </View>
      {criteria.map((c) => (
        <View key={c.key} style={[styles.row, card.line]}>
          <View style={styles.colName}>
            <Name c={c} />
          </View>
          <View style={styles.colScore}>
            <Points score={c.score} max={c.max} />
          </View>
          <View style={styles.colBar}>
            <Bar c={c} />
          </View>
          {noted ? <Words text={c.note} style={[styles.note, styles.colNote]} /> : null}
        </View>
      ))}
    </View>
  );
}

export function Skills({ skills, phone }: { skills: MarkedPageData['skills']; phone: boolean }) {
  if (skills.length === 0) return null;
  return (
    <View style={[styles.skills, phone && styles.skillsPhone]}>
      <Text style={styles.skillsTitle}>Key skills demonstrated</Text>
      <View style={styles.chips}>
        {skills.map((k) => (
          <View key={k.label} style={styles.chip}>
            <Icon name={skillIcon(k.icon)} size={16} color={Maple.blue} />
            <Text style={styles.chipText}>{k.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function BreakdownCard({ work, phone }: { work: MarkedPageData; phone: boolean }) {
  const [open, setOpen] = useState(false);
  const race = work.rubric === 'RACE';
  if (work.criteria.length === 0) return work.skills.length > 0 ? <View style={styles.card}><Skills skills={work.skills} phone={phone} /></View> : null;
  return (
    <View style={styles.card}>
      <View style={styles.titleRow}>
        <Text style={styles.title} accessibilityRole="header">
          {race ? 'RACE assessment breakdown' : 'Assessment breakdown'}
        </Text>
        {race ? (
          <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="What RACE means" hitSlop={10}>
            <Icon name="info" size={18} color={Maple.secondary} />
          </Pressable>
        ) : null}
        {race && !phone ? (
          <View style={styles.legend}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>RACE</Text>
            </View>
            <Text style={card.text}>{work.criteria.map((c) => c.label).join(' · ')}</Text>
          </View>
        ) : null}
      </View>
      <Table criteria={work.criteria} phone={phone} />
      {work.skills.length > 0 ? <View style={styles.rule} /> : null}
      <Skills skills={work.skills} phone={phone} />
      <Sheet visible={open} title="What RACE means" onClose={() => setOpen(false)}>
        <Text style={card.text}>Your teacher marks four things, each for the same share of the marks.</Text>
        {RACE.map((r) => (
          <View key={r.key} style={[card.line, styles.meaning]}>
            <Text style={card.name}>{r.label}</Text>
            <Text style={card.text}>{`${r.hint}.`}</Text>
          </View>
        ))}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: Space.sm, gap: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs, minHeight: 28, paddingHorizontal: Space.xs },
  title: { ...TypeScale.lead, fontWeight: '700', color: Maple.navy },
  legend: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, marginLeft: 'auto' },
  badge: { paddingHorizontal: Space.xs, paddingVertical: 1, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
  badgeText: { ...TypeScale.meta, fontWeight: '700', color: Maple.blue },
  table: { borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 44, paddingHorizontal: Space.sm, paddingVertical: Space.xxs },
  headRow: { minHeight: 32, backgroundColor: Maple.blueSoft },
  head: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  colName: { width: 118 },
  colScore: { width: 62 },
  colBar: { flex: 88, minWidth: 0 },
  colNote: { flex: 152, minWidth: 0 },
  name: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  nameText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  points: { alignSelf: 'flex-start', minWidth: 48, alignItems: 'center', paddingHorizontal: Space.xs, paddingVertical: 3, borderRadius: Radii.controlLarge },
  strong: { backgroundColor: Maple.successSoft },
  weak: { backgroundColor: Maple.goldTint },
  pointsText: { ...TypeScale.label, fontWeight: '700' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  track: { flex: 1, height: 10, borderRadius: Radii.pill, backgroundColor: Maple.borderStrong, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: Radii.pill, backgroundColor: Maple.blue },
  percent: { ...TypeScale.meta, width: 38, color: Maple.body },
  note: { ...TypeScale.meta, color: Maple.body },
  stack: { gap: Space.xs, padding: Space.sm },
  stackHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rule: { height: 1, marginHorizontal: Space.xs, backgroundColor: Maple.border },
  skills: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm, paddingHorizontal: Space.xs },
  skillsPhone: { flexDirection: 'column', alignItems: 'flex-start' },
  skillsTitle: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  chip: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, minHeight: 30, paddingHorizontal: Space.xs, borderRadius: Radii.pill, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.subtle },
  chipText: { ...TypeScale.meta, color: Maple.body },
  meaning: { gap: Space.xxs, paddingVertical: Space.sm },
});
