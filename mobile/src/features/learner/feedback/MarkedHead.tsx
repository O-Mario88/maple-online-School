/** The top of a marked assignment: what it is, when it was marked, its score, and the page's tabs. */
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Icon } from '@/components/icon';
import { Sheet } from '@/components/ui/Sheet';
import { useOpenTabInView } from '@/components/ui/open-tab-in-view';
import { Maple, Radii, Space, TabIndicator, TypeScale } from '@/constants/maple';
import { Crumbs } from '@/features/learner/work/Crumbs';
import { card } from '@/features/learner/work/work-style';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';
import { bandFor, bandRanges, type WorkBand } from '@/lib/work/bands';

import { dayText, type MarkedPageData, type MarkedTab } from './marked';
import { Badge, usePageTitle } from '@/components/ui';

const TABS: readonly { key: MarkedTab; label: string; icon: IconName }[] = [
  { key: 'overview', label: 'Overview', icon: 'doc' },
  { key: 'detail', label: 'Detailed feedback', icon: 'list' },
  { key: 'pages', label: 'Annotated work', icon: 'image' },
  { key: 'media', label: 'Voice & video', icon: 'play' },
  { key: 'practice', label: 'Remedial practice', icon: 'target' },
];

const RING = 72;
const RING_LINE = 6;
const RADIUS = (RING - RING_LINE) / 2;
const AROUND = 2 * Math.PI * RADIUS;
const WHOLE = 100;

/** How each kind of level is drawn. Only a good mark has the tick: a low one shows what to aim at. */
const LOOK: Readonly<Record<WorkBand['tone'], { line: string; text: string; soft: string; icon: IconName }>> = {
  good: { line: Maple.success, text: Maple.successText, soft: Maple.successSoft, icon: 'tick' },
  warning: { line: Maple.warning, text: Maple.warningText, soft: Maple.warningSoft, icon: 'target' },
  danger: { line: Maple.error, text: Maple.errorText, soft: Maple.errorSoft, icon: 'target' },
};

const lookOf = (work: MarkedPageData) => LOOK[bandFor(work.bands, work.score, work.max_score)?.tone ?? 'good'];

function Ring({ percent, line }: { percent: number; line: string }) {
  return (
    <View style={styles.ring} accessible accessibilityRole="image" accessibilityLabel={`${percent} percent`}>
      <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
        <Circle cx={RING / 2} cy={RING / 2} r={RADIUS} fill="none" stroke={Maple.blueSelected} strokeWidth={RING_LINE} />
        <Circle cx={RING / 2} cy={RING / 2} r={RADIUS} fill="none" stroke={line} strokeWidth={RING_LINE} strokeLinecap="round" strokeDasharray={`${(AROUND * percent) / WHOLE} ${AROUND}`} transform={`rotate(-90 ${RING / 2} ${RING / 2})`} />
      </Svg>
      <Text style={styles.ringText}>{`${percent}%`}</Text>
    </View>
  );
}

function When({ text }: { text: string }) {
  return (
    <View style={styles.when}>
      <Icon name="calendar" size={18} color={Maple.blue} />
      <Text style={styles.whenText}>{text}</Text>
    </View>
  );
}

function LevelChip({ work }: { work: MarkedPageData }) {
  const [open, setOpen] = useState(false);
  const look = lookOf(work);
  if (!work.level) return null;
  return (
    <>
      <Pressable style={[styles.level, { backgroundColor: look.soft }]} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${work.framework}: ${work.level}. What the levels mean`}>
        <Icon name="award" size={18} color={look.text} />
        <Text style={[styles.levelText, { color: look.text }]}>{`${work.framework}: ${work.level}`}</Text>
        <Icon name="info" size={18} color={look.text} />
      </Pressable>
      <Sheet visible={open} title="What the levels mean" onClose={() => setOpen(false)}>
        <Text style={card.text}>The level follows your mark on this assignment.</Text>
        {bandRanges(work.bands).map(([name, share]) => (
          <View key={name} style={[card.line, styles.levelRow]}>
            <Text style={card.name}>{name}</Text>
            <Text style={card.text}>{share}</Text>
          </View>
        ))}
      </Sheet>
    </>
  );
}

function ScoreCard({ work, wide, phone }: { work: MarkedPageData; wide: boolean; phone: boolean }) {
  const look = lookOf(work);
  return (
    <View style={[styles.score, wide && styles.scoreWide]}>
      <View style={[styles.marks, wide && styles.marksWide]}>
        <Ring percent={work.percent} line={look.line} />
        <View style={styles.rule} />
        <View>
          <Text style={styles.points}>{`${work.score}/${work.max_score}`}</Text>
          <Text style={styles.whenText}>Score</Text>
        </View>
        {phone ? null : <LevelChip work={work} />}
      </View>
      {phone ? <LevelChip work={work} /> : null}
      {wide ? <View style={styles.rule} /> : null}
      <View style={[styles.verdict, wide && styles.verdictWide]}>
        <View testID="verdict-mark" style={[styles.verdictTick, { backgroundColor: look.line }]}>
          <Icon name={look.icon} size={18} color={Maple.white} />
        </View>
        <View style={card.grow}>
          <Text style={styles.verdictTitle}>{work.verdict}</Text>
          {work.summary ? <Text style={styles.verdictText}>{work.summary}</Text> : null}
        </View>
      </View>
    </View>
  );
}

function Tabs({ tab, onTab, wide }: { tab: MarkedTab; onTab: (tab: MarkedTab) => void; wide: boolean }) {
  const [strip, placed] = useOpenTabInView(tab);
  return (
    <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabRow} accessibilityRole="tablist">
      {TABS.map((t) => {
        const on = t.key === tab;
        return (
          <Pressable key={t.key} onLayout={placed(t.key)} style={[styles.tab, wide && styles.tabWide]} onPress={() => onTab(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <Icon name={t.icon} size={20} color={Maple.blue} />
            <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
            {on ? <View style={styles.tabLine} /> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function MarkedHead({ work, tab, onTab, wide, phone }: { work: MarkedPageData; tab: MarkedTab; onTab: (tab: MarkedTab) => void; wide: boolean; phone: boolean }) {
  const titleType = usePageTitle();
  return (
    <>
      <Crumbs items={[{ label: 'Assignments', href: '/learn/assignments' }, { label: work.subject }, { label: 'Feedback', here: true }]} />
      <View style={[styles.titleRow, phone && styles.titleRowPhone]}>
        <Text style={[styles.title, phone && styles.titlePhone, titleType]} {...PAGE_TITLE}>
          {work.title}
        </Text>
        <View style={styles.graded}>
          <Icon name="check" size={18} color={Maple.successText} />
          <Text style={styles.gradedText}>Graded</Text>
        </View>
        {work.late_seconds > 0 ? <Badge label="Handed in late" tone="warning" /> : null}
        {phone ? null : <View style={styles.ruleShort} />}
        {work.submitted_at ? <When text={dayText('Submitted', work.submitted_at)} /> : null}
        <When text={dayText('Marked', work.marked_at)} />
      </View>
      <ScoreCard work={work} wide={wide} phone={phone} />
      <Tabs tab={tab} onTab={onTab} wide={wide} />
    </>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xl, rowGap: Space.xs },
  titleRowPhone: { gap: Space.sm },
  title: { ...TypeScale.pageTitle, color: Maple.navy },
  titlePhone: TypeScale.sectionTitle,
  graded: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.control, backgroundColor: Maple.successSoft },
  gradedText: { ...TypeScale.label, fontWeight: '600', color: Maple.successText },
  when: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  whenText: { ...TypeScale.bodySecondary, color: Maple.body },
  rule: { width: 1, height: 48, backgroundColor: Maple.borderStrong },
  ruleShort: { width: 1, height: 20, backgroundColor: Maple.borderStrong },
  score: { gap: Space.md, padding: Space.md, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  scoreWide: { flexDirection: 'row', alignItems: 'center', paddingVertical: Space.xxs, paddingLeft: Space.xxxl, minHeight: 84 },
  marks: { flexDirection: 'row', alignItems: 'center', gap: Space.xl },
  marksWide: { flex: 860, minWidth: 0 },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  ringText: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
  points: { ...TypeScale.heroTitlePhone, color: Maple.navy },
  level: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: Space.xs, minHeight: 34, marginLeft: 'auto', marginRight: 'auto', paddingHorizontal: Space.sm, borderRadius: Radii.controlLarge },
  levelText: { ...TypeScale.label, fontWeight: '700' },
  levelRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Space.sm, paddingVertical: Space.sm },
  verdict: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  verdictWide: { flex: 1180, minWidth: 0, paddingLeft: Space.md },
  verdictTick: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.pill },
  verdictTitle: { ...TypeScale.sectionTitle, color: Maple.navy },
  verdictText: { ...TypeScale.bodySecondary, color: Maple.body },
  tabs: { flexGrow: 0, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  tabRow: { flexGrow: 1 },
  tab: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xs, minHeight: 46, paddingHorizontal: Space.sm },
  tabWide: { flexGrow: 1, gap: Space.sm, paddingHorizontal: Space.xl },
  tabText: { ...TypeScale.nav, color: Maple.body },
  tabTextOn: { fontWeight: '700', color: Maple.blue },
  tabLine: { position: 'absolute', left: 0, right: 0, bottom: 0, height: TabIndicator.thickness, backgroundColor: Maple.blue },
});
