/** The top of the workspace: where it is, what it is, when it is due, how far along the learner is, and its tabs. */
import Head from 'expo-router/head';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { useOpenTabInView } from '@/components/ui/open-tab-in-view';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';

import { Crumbs } from './Crumbs';
import { TimeLeft } from './Timed';
import type { Workspace } from './useWorkspace';
import { dueText, type PageTab, type WorkPage, whenText } from './workspace';
import { Badge, usePageTitle } from '@/components/ui';

const TABS: readonly { key: PageTab; label: string; icon: IconName }[] = [
  { key: 'instructions', label: 'Instructions', icon: 'doc' },
  { key: 'work', label: 'My Work', icon: 'squarePen' },
  { key: 'submit', label: 'Submit', icon: 'uploadTray' },
  { key: 'feedback', label: 'Feedback', icon: 'chatBubble' },
];
const PROGRESS_WIDTH = 232;

function Due({ work }: { work: WorkPage }) {
  const { status, submitted_at, due_at } = work;
  const handedIn = status === 'submitted' || status === 'graded';
  const text = status === 'graded' ? 'Marked' : handedIn ? `Submitted ${submitted_at ? whenText(submitted_at) : ''}`.trim() : dueText(due_at);
  return (
    <View style={[styles.due, handedIn && styles.dueIn]}>
      <Icon name={handedIn ? 'tick' : 'calendar'} size={16} color={handedIn ? Maple.successText : Maple.warningText} />
      <Text style={[styles.dueText, handedIn && styles.dueTextIn]}>{text}</Text>
    </View>
  );
}

function Progress({ s, phone }: { s: Workspace; phone: boolean }) {
  const { done, total, percent } = s.progress;
  // Work handed in is past its checklist: the due line says where it stands.
  if (total === 0 || s.work.status === 'submitted' || s.work.status === 'graded') return null;
  return (
    <View style={[styles.progress, phone && styles.progressPhone]}>
      {phone ? null : <View style={styles.rule} />}
      <Text style={styles.meta}>{`Your progress:  ${done} of ${total} completed`}</Text>
      <View style={[styles.track, phone && styles.trackPhone]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }} accessibilityLabel="Your progress">
        <View style={[styles.fill, { width: `${percent}%` }]} />
      </View>
      <Text style={styles.meta}>{`${percent}%`}</Text>
    </View>
  );
}

/** Where the work is, what it is and when it is due; `clock` is the time left of timed work. */
export function WorkTitle({ work, phone, clock, children }: { work: WorkPage; phone: boolean; clock?: number | null; children?: ReactNode }) {
  const titleType = usePageTitle();
  return (
    <>
      <Head>
        <title>{`${work.title} · Maple`}</title>
      </Head>
      <Crumbs items={[{ label: 'Assignments', href: '/learn/assignments' }, { label: work.subject }]} />
      <Text style={[styles.title, phone && styles.titlePhone, titleType]} {...PAGE_TITLE}>
        {work.title}
      </Text>
      <View style={styles.facts}>
        <View style={[styles.factsLeft, phone && styles.factsPhone]}>
          {work.subtitle ? <Text style={styles.meta}>{work.subtitle}</Text> : null}
          {work.subtitle && !phone ? <View style={styles.rule} /> : null}
          <View style={styles.kind}>
            <Text style={styles.kindText}>{work.kind}</Text>
          </View>
          <Due work={work} />
          {clock === null || clock === undefined ? null : <TimeLeft seconds={clock} />}
          {work.late_seconds > 0 ? <Badge label="Handed in late" tone="warning" /> : null}
        </View>
        {children}
      </View>
    </>
  );
}

export function WorkHead({ s, tab, onTab, phone }: { s: Workspace; tab: PageTab; onTab: (tab: PageTab) => void; phone: boolean }) {
  const [strip, placed] = useOpenTabInView(tab);
  return (
    <View style={styles.head}>
      <WorkTitle work={s.work} phone={phone} clock={s.secondsLeft}>
        <Progress s={s} phone={phone} />
      </WorkTitle>
      <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabRow} accessibilityRole="tablist">
        {TABS.map((t, i) => {
          const on = t.key === tab;
          return (
            <View key={t.key} style={styles.tabHolder} onLayout={placed(t.key)}>
              {i > 0 && !on && TABS[i - 1].key !== tab ? <View style={styles.rule} /> : null}
              <Pressable style={[styles.tab, phone && styles.tabPhone, on && styles.tabOn]} onPress={() => onTab(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                <Icon name={t.icon} size={18} color={on ? Maple.white : Maple.navy} />
                <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: Space.xs },
  title: { ...TypeScale.pageTitle, color: Maple.navy },
  titlePhone: TypeScale.sectionTitle,
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm },
  factsLeft: { flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.md, rowGap: Space.xs },
  factsPhone: { width: '100%', gap: Space.xs },
  meta: { ...TypeScale.bodySecondary, color: Maple.body },
  rule: { width: 1, height: 20, backgroundColor: Maple.borderStrong },
  kind: { paddingHorizontal: Space.md, paddingVertical: 2, borderRadius: Radii.control, backgroundColor: Maple.blue },
  kindText: { ...TypeScale.label, color: Maple.white },
  due: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.sm, paddingVertical: 2, borderRadius: Radii.control, backgroundColor: Maple.goldSoft },
  dueIn: { backgroundColor: Maple.successSoft },
  dueText: { ...TypeScale.label, color: Maple.navy },
  dueTextIn: { color: Maple.successText },
  progress: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  progressPhone: { width: '100%', gap: Space.xs, flexWrap: 'wrap' },
  track: { width: PROGRESS_WIDTH, height: 10, borderRadius: Radii.pill, backgroundColor: Maple.blueSelected, overflow: 'hidden' },
  trackPhone: { flex: 1, width: undefined, minWidth: 80 },
  fill: { height: '100%', borderRadius: Radii.pill, backgroundColor: Maple.blue },
  tabs: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: Maple.borderStrong },
  tabRow: { alignItems: 'flex-end' },
  tabHolder: { flexDirection: 'row', alignItems: 'center' },
  tab: { flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 40, paddingHorizontal: Space.xl, borderTopLeftRadius: Radii.control, borderTopRightRadius: Radii.control },
  tabPhone: { gap: Space.xs, paddingHorizontal: Space.sm, minHeight: 44 },
  tabOn: { backgroundColor: Maple.blue },
  tabText: { ...TypeScale.label, color: Maple.navy },
  tabTextOn: { fontWeight: '600', color: Maple.white },
});
