/** The top of the activity page: where it sits, the navy hero that names the activity, and its five tabs. */
import Head from 'expo-router/head';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Tap, usePageTitle } from '@/components/ui';
import { useOpenTabInView } from '@/components/ui/open-tab-in-view';
import { ControlHeight, Maple, Radii, Space, TabIndicator, TypeScale } from '@/constants/maple';
import { Crumbs } from '@/features/learner/work/Crumbs';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { shortDayMonth } from '@/lib/format/dates';
import type { IconName } from '@/lib/icons';

import { type ActivityView, heroStatus, type PageTab, type TabInfo } from './activity-page';
import { TONES } from './page-style';
import { Done } from './parts';

function Fact({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.fact}>
      <Icon name={icon} size={20} color={Maple.white} />
      <Text style={styles.factText}>{text}</Text>
    </View>
  );
}

function Hero({ view, phone, drawn }: { view: ActivityView; phone: boolean; drawn: boolean }) {
  const title = usePageTitle();
  const status = heroStatus(view);
  return (
    <View style={styles.hero}>
      {view.art && drawn ? <Image source={view.art} decorative style={styles.art} contentFit="cover" contentPosition="right" /> : null}
      <View style={[styles.heroText, !drawn && styles.heroTextAlone, phone && styles.heroTextPhone]}>
        <Text style={styles.eyebrow}>{[view.kind, view.level].filter(Boolean).join('  •  ').toUpperCase()}</Text>
        <View style={styles.titleRow}>
          <Text style={[styles.title, title]} {...PAGE_TITLE}>
            {view.title}
          </Text>
          <View style={[styles.status, { backgroundColor: status.tone === 'good' ? TONES.good.bg : status.tone === 'warning' ? Maple.goldSoft : Maple.blueSelected }]}>
            <Text style={[styles.statusText, { color: status.tone === 'good' ? TONES.good.fg : Maple.navy }]}>{status.label}</Text>
          </View>
        </View>
        <View style={styles.facts}>
          {view.topic ? <Fact icon="coins" text={view.topic} /> : null}
          {view.minutes ? <Fact icon="clock" text={`${view.minutes} min`} /> : null}
          {view.marks ? <Fact icon="award" text={`${view.marks} marks`} /> : null}
          {view.dueAt ? <Fact icon="calendar" text={`Due ${shortDayMonth(view.dueAt)}`} /> : null}
        </View>
      </View>
    </View>
  );
}

const MARK_SAYS: Readonly<Record<TabInfo['state'], string>> = { open: '', locked: 'locked', done: 'done' };

function TabRow({ tabs, tab, onTab }: { tabs: readonly TabInfo[]; tab: PageTab; onTab: (tab: PageTab) => void }) {
  const [strip, placed] = useOpenTabInView(tab);
  return (
    <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabRow} accessibilityRole="tablist" accessibilityLabel="Parts of this activity">
      {tabs.map((t) => {
        const on = t.key === tab;
        const says = MARK_SAYS[t.state];
        return (
          <View key={t.key} onLayout={placed(t.key)}>
            <Tap role="tab" selected={on} onPress={() => onTab(t.key)} label={says ? `${t.label}, ${says}` : t.label} style={styles.tab}>
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
              {t.state === 'locked' ? <Icon name="lock" size={18} color={on ? Maple.navy : Maple.secondary} /> : null}
              {t.state === 'done' ? <Done size={20} /> : null}
              {on ? <View style={styles.tabUnder} /> : null}
            </Tap>
          </View>
        );
      })}
    </ScrollView>
  );
}

interface ActivityHeadProps {
  readonly view: ActivityView;
  readonly tabs: readonly TabInfo[];
  readonly tab: PageTab;
  readonly onTab: (tab: PageTab) => void;
  readonly phone: boolean;
  /** Whether there is room for the hero's drawing beside its words. */
  readonly drawn: boolean;
}

export function ActivityHead({ view, tabs, tab, onTab, phone, drawn }: ActivityHeadProps) {
  return (
    <View style={styles.head}>
      <Head>
        <title>{`${view.title} · Maple`}</title>
      </Head>
      <Crumbs items={[{ label: 'My Learning', href: '/' }, { label: 'Assignments', href: '/learn/assignments' }, { label: view.subject, here: true }]} />
      <Hero view={view} phone={phone} drawn={drawn} />
      <TabRow tabs={tabs} tab={tab} onTab={onTab} />
    </View>
  );
}

/** The drawing keeps its own shape (816 by 217 in the design) at the hero's height. */
const ART_SHAPE = 816 / 217;

const styles = StyleSheet.create({
  head: { gap: Space.sm },
  hero: { borderRadius: Radii.card, backgroundColor: Maple.navy, overflow: 'hidden', justifyContent: 'center' },
  art: { position: 'absolute', right: 0, top: 0, bottom: 0, aspectRatio: ART_SHAPE },
  heroText: { gap: Space.sm, paddingHorizontal: Space.xxl, paddingVertical: Space.xl, maxWidth: '60%' },
  heroTextAlone: { maxWidth: '100%' },
  heroTextPhone: { paddingHorizontal: Space.md, paddingVertical: Space.lg, maxWidth: '100%' },
  eyebrow: { ...TypeScale.eyebrow, color: Maple.white },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Space.md, rowGap: Space.xs },
  title: { color: Maple.white, flexShrink: 1 },
  status: { paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.control },
  statusText: { ...TypeScale.label, fontWeight: '700' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Space.xxl, rowGap: Space.xs },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  factText: { ...TypeScale.body, fontWeight: '500', color: Maple.white },
  tabs: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: Maple.borderStrong },
  tabRow: { gap: Space.xl, paddingHorizontal: Space.md },
  tab: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.large, paddingHorizontal: Space.xs },
  tabText: { ...TypeScale.body, fontWeight: '500', color: Maple.secondary },
  tabTextOn: { fontWeight: '700', color: Maple.navy },
  tabUnder: { position: 'absolute', left: 0, right: 0, bottom: 0, height: TabIndicator.thickness, borderTopLeftRadius: Radii.control, borderTopRightRadius: Radii.control, backgroundColor: Maple.navy },
});
