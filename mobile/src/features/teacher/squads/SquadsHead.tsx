/** The top of the Study Squads page: its title, the class and subject it shows, the two ways to form squads, and its tabs. */
import Head from 'expo-router/head';
import { StyleSheet, Text, View } from 'react-native';

import { usePageTitle } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton } from '@/features/learner/activity/parts';
import { SelectBox } from '@/features/teacher/marking/marking-parts';
import { PAGE_TITLE } from '@/lib/fonts/type';

import { PAGE_TABS, waiting } from './squads-page';
import { TabStrip } from './TabStrip';
import type { SquadsPageState } from './useSquadsPage';

const named = (names: readonly string[]) => names.map((n) => ({ key: n, label: n }));

export function SquadsHead({ s, stacked }: { s: SquadsPageState; stacked: boolean }) {
  const title = usePageTitle();
  const { view } = s;
  const cases = waiting(view.cases).length;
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
      <TabStrip says="Parts of Study Squads" tabs={PAGE_TABS.map((t) => (t.key === 'moderation' ? { ...t, count: cases } : t))} value={s.tab} onChange={s.setTab} />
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
});
