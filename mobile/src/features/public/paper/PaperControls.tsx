/**
 * The past paper page's controls (Dec 2026 reference): the paper tabs with Download PDF and Share, the
 * question numbers with the timer, the note for parts that need an account, and the Question Navigation bar.
 */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Tap } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { clockOf } from '@/lib/classroom';

import { CARD_SHADOW } from '../palette';
import type { Paper } from './paper';

export const PAPER_TABS = ['Paper 1', 'Paper 2', 'Marking Scheme', 'Exam Report', 'Related Resources'] as const;
export type PaperTab = (typeof PAPER_TABS)[number];

const TICK_MS = 1000;
const WIDE_NUMBERS = 10;
const PHONE_NUMBERS = 5;
const NUMBER = ControlHeight.standard;
const LEGEND_MARK = 20;

function useStopwatch(): [number, () => void] {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setSeconds((n) => n + 1), TICK_MS);
    return () => clearInterval(id);
  }, []);
  return [seconds, () => setSeconds(0)];
}

/** 00:12:34 style, always with hours, as on the reference timer. */
export function longClock(seconds: number): string {
  const c = clockOf(seconds);
  return c.split(':').length === 2 ? `00:${c.padStart(5, '0')}` : c.padStart(8, '0');
}

const signUp = () => router.push('/sign-up');

/** Paper 1 is open; the other tabs are part of the full paper. */
export function PaperTabs({ paper, tab, onTab, wide }: { paper: Paper; tab: PaperTab; onTab: (t: PaperTab) => void; wide: boolean }) {
  const here = `/past-papers/${paper.board}/${paper.subject}/${paper.year}`;
  const share = async () => {
    try {
      await Share.share({ message: `${paper.title} past paper on Maple: ${here}` });
    } catch {
      // Sharing was cancelled; nothing to do.
    }
  };
  return (
    <View style={s.tabsRow}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs} accessibilityRole="tablist">
        {PAPER_TABS.map((t) => {
          const on = t === tab;
          return (
            <Tap key={t} role="tab" label={t} selected={on} onPress={() => onTab(t)} style={[s.tab, on && s.tabOn]} hoverStyle={s.tabHover}>
              <Text style={[s.tabText, on && s.tabTextOn]}>{t}</Text>
            </Tap>
          );
        })}
      </ScrollView>
      {wide ? (
        <View style={s.tabActions}>
          <Button label="Download PDF" icon="download" variant="secondary" onPress={signUp} accessibilityHint="Needs a free account" />
          <Button label="Share" icon="share" variant="secondary" onPress={share} />
        </View>
      ) : null}
    </View>
  );
}

/** Question 1 is free; any other number asks for a free account. */
export function QuestionNumbers({ paper, onLocked, wide }: { paper: Paper; onLocked: (n: number | null) => void; wide: boolean }) {
  const [seconds, resetClock] = useStopwatch();
  const shown = Math.min(paper.questions, wide ? WIDE_NUMBERS : PHONE_NUMBERS);
  return (
    <View style={s.numbersRow}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.numbers}>
        {Array.from({ length: shown }, (_, i) => i + 1).map((n) => (
          <Tap key={n} label={n === 1 ? 'Question 1, free' : `Question ${n}, needs a free account`} selected={n === 1} onPress={() => onLocked(n === 1 ? null : n)} style={[s.num, n === 1 && s.numOn]} hoverStyle={n === 1 ? undefined : s.numHover}>
            <Text style={[s.numText, n === 1 && s.numTextOn]}>{String(n)}</Text>
          </Tap>
        ))}
        {paper.questions > shown ? (
          <View style={s.num}>
            <Text style={s.numText}>…</Text>
          </View>
        ) : null}
        {paper.questions > 1 ? (
          <Tap label="Next question" onPress={() => onLocked(2)} style={s.num} hoverStyle={s.numHover}>
            <Icon name="chevronRight" size={IconSize.inline} color={Maple.navy} />
          </Tap>
        ) : null}
      </ScrollView>
      {wide ? (
        <View style={s.clockRow}>
          <View style={s.timer} accessible accessibilityLabel={`Time on this paper: ${clockOf(seconds)}`}>
            <Icon name="clock" size={IconSize.inline + 2} color={Maple.navy} />
            <Text style={s.timerText}>{longClock(seconds)}</Text>
          </View>
          <Button label="Reset" variant="secondary" onPress={resetClock} />
        </View>
      ) : null}
    </View>
  );
}

/** Says a tab or question is in the full paper, with the way to open it. */
export function LockedNote({ text }: { text: string }) {
  return (
    <View style={s.locked} accessibilityLiveRegion="polite">
      <Icon name="lock" size={IconSize.inline} color={Maple.blue} />
      <Text style={s.lockedText}>{text}</Text>
      <Button label="Create account" variant="tertiary" compact onPress={signUp} />
    </View>
  );
}

function Legend({ mark, label }: { mark: React.ReactNode; label: string }) {
  return (
    <View style={s.legendItem}>
      {mark}
      <Text style={s.legendText}>{label}</Text>
    </View>
  );
}

/** What the question numbers' marks mean, and the way on to Question 2. */
export function QuestionNav({ onNext, wide }: { onNext: () => void; wide: boolean }) {
  return (
    <View style={[s.nav, !wide && s.navPhone]}>
      <Text style={s.navTitle} accessibilityRole="header">
        Question Navigation
      </Text>
      <View style={s.legend}>
        <Legend
          label="Free"
          mark={
            <View style={[s.mark, s.markFree]}>
              <Text style={s.markText}>1</Text>
            </View>
          }
        />
        <Legend label="Premium" mark={<Icon name="lock" size={IconSize.inline + 2} color={Maple.warning} />} />
        <Legend
          label="Answered"
          mark={
            <View style={[s.mark, s.markDone]}>
              <Icon name="check" size={IconSize.inline - 2} color={Maple.white} />
            </View>
          }
        />
        <Legend label="Flagged" mark={<Icon name="flag" size={IconSize.inline + 2} color={Maple.error} />} />
      </View>
      {wide ? <View style={s.flex} /> : null}
      <Button label="Next Question →" variant={wide ? 'secondary' : 'primary'} block={!wide} onPress={onNext} />
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  tabsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm },
  tabs: { gap: Space.xxs },
  tab: { minHeight: ControlHeight.touch, justifyContent: 'center', paddingHorizontal: Space.lg, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.canvas },
  tabOn: { backgroundColor: Maple.surface, borderColor: Maple.border, ...CARD_SHADOW },
  tabHover: { backgroundColor: Maple.subtle },
  tabText: { ...TypeScale.label, color: Maple.body },
  tabTextOn: { fontWeight: '700', color: Maple.navy },
  tabActions: { flexDirection: 'row', gap: Space.sm, marginLeft: 'auto' },
  numbersRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm },
  numbers: { gap: Space.xs + 2 },
  num: { width: NUMBER, height: NUMBER, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  numOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },
  numHover: { borderColor: Maple.blueLine },
  numText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  numTextOn: { color: Maple.white },
  clockRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, marginLeft: 'auto' },
  timer: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.standard, paddingHorizontal: Space.lg, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSelected },
  timerText: { ...TypeScale.label, fontWeight: '700', color: Maple.navy, fontVariant: ['tabular-nums'] },
  locked: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.sm, paddingVertical: Space.xs, paddingHorizontal: Space.md, borderRadius: Radii.card, backgroundColor: Maple.blueSoft },
  lockedText: { ...TypeScale.bodySecondary, flex: 1, minWidth: 200, color: Maple.navy },
  nav: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xl, paddingVertical: Space.md, paddingHorizontal: Space.xl, borderRadius: Radii.panel, backgroundColor: Maple.surface, ...CARD_SHADOW },
  navPhone: { flexDirection: 'column', alignItems: 'stretch', gap: Space.md, padding: Space.lg },
  navTitle: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
  legend: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xl },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  legendText: { ...TypeScale.bodySecondary, color: Maple.body },
  mark: { width: LEGEND_MARK, height: LEGEND_MARK, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control / 2 },
  markFree: { backgroundColor: Maple.blue },
  markDone: { backgroundColor: Maple.success },
  markText: { ...TypeScale.meta, fontWeight: '700', color: Maple.white },
});
