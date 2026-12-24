/** The top of the Study Squads page: its title, the class and subject it shows, the two ways to form squads, and its tabs. */
import Head from 'expo-router/head';
import { type ComponentRef, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Tap, usePageTitle } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space, TabIndicator, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton } from '@/features/learner/activity/parts';
import { SelectBox } from '@/features/teacher/marking/marking-parts';
import { PAGE_TITLE } from '@/lib/fonts/type';

import { Count } from './squads-parts';
import { PAGE_TABS, waiting } from './squads-page';
import type { SquadsPageState } from './useSquadsPage';

/** How much of the tab before the open one stays in sight. */
const TAB_PEEK = 48;

const named = (names: readonly string[]) => names.map((n) => ({ key: n, label: n }));

export function SquadsHead({ s, stacked }: { s: SquadsPageState; stacked: boolean }) {
  const title = usePageTitle();
  const { view } = s;
  const cases = waiting(view.cases).length;
  // On a phone the strip is wider than the card, so the tab that is open is brought into it.
  const strip = useRef<ComponentRef<typeof ScrollView>>(null);
  const showTab = (left: number) => strip.current?.scrollTo({ x: Math.max(0, left - TAB_PEEK), animated: false });
  return (
    <View style={[ui.card, styles.card]}>
      <Head>
        <title>Study Squads · Maple</title>
      </Head>
      <View style={[styles.top, stacked && styles.topStacked]}>
        <View style={[styles.names, !stacked && ui.grow]}>
          <Text style={[styles.title, title]} {...PAGE_TITLE}>
            Study Squads
          </Text>
          <View style={[ui.wrap, styles.picks]}>
            <View>
              <SelectBox plain label="Class" value={view.className} options={named(view.classes)} onChange={s.actions.pickClass} />
            </View>
            <View>
              <SelectBox plain label="Subject" value={view.subject} options={named(view.subjects)} onChange={s.actions.pickSubject} />
            </View>
          </View>
        </View>
        <View style={[ui.wrap, styles.buttons]}>
          <PageButton label="Create squad" icon="plus" onPress={() => s.setDrawer({ kind: 'create' })} />
          <PageButton label="Group learners" icon="people" look="quiet" onPress={() => s.setDrawer({ kind: 'group' })} />
        </View>
      </View>
      <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabRow} accessibilityRole="tablist" accessibilityLabel="Parts of Study Squads">
        {PAGE_TABS.map((t, i) => {
          const on = t.key === s.tab;
          const count = t.key === 'moderation' ? cases : 0;
          return (
            <View key={on ? `${t.key}-on` : t.key} style={styles.tabCell} onLayout={on ? (e) => showTab(e.nativeEvent.layout.x) : undefined}>
              {i > 0 ? <View style={styles.divider} /> : null}
              <Tap role="tab" selected={on} onPress={() => s.setTab(t.key)} label={count > 0 ? `${t.label}, ${count} waiting` : t.label} style={styles.tab}>
                <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
                {count > 0 ? <Count n={count} /> : null}
                {on ? <View style={styles.tabUnder} /> : null}
              </Tap>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { paddingBottom: 0, gap: Space.md },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.lg },
  topStacked: { flexDirection: 'column', alignItems: 'stretch', gap: Space.md },
  names: { gap: Space.xxs, minWidth: 0 },
  title: { color: Maple.navy },
  picks: { columnGap: Space.xl, alignItems: 'flex-start' },
  buttons: { gap: Space.sm },
  tabs: { flexGrow: 0, marginHorizontal: -Space.md, borderTopWidth: 1, borderTopColor: Maple.border },
  tabRow: { paddingHorizontal: Space.xs },
  tabCell: { flexDirection: 'row', alignItems: 'center' },
  divider: { width: 1, height: 20, backgroundColor: Maple.border },
  tab: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.large, paddingHorizontal: Space.xl },
  tabText: { ...TypeScale.body, fontWeight: '500', color: Maple.secondary },
  tabTextOn: { fontWeight: '700', color: Maple.navy },
  tabUnder: { position: 'absolute', left: Space.md, right: Space.md, bottom: 0, height: TabIndicator.thickness, borderTopLeftRadius: Radii.control, borderTopRightRadius: Radii.control, backgroundColor: Maple.navy },
});
