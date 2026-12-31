/** The top of the activity form: where it sits, the navy hero naming the activity, whether the draft is saved, and the tabs. */
import Head from 'expo-router/head';
import { type ComponentRef, Fragment, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Tap, usePageTitle } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space, TabIndicator, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton } from '@/features/learner/activity/parts';
import { Crumbs } from '@/features/learner/work/Crumbs';
import { PAGE_TITLE } from '@/lib/fonts/type';

import { labelOf, type SaveState, tabsOf, totalMarks } from './form-page';
import { paperOf } from './paper-page';
import type { FormState } from './useActivityForm';

/** The drawing keeps its own shape (816 by 217 in the design) at the hero's height. */
const ART_SHAPE = 816 / 217;
/** How much of the tab before the open one stays in sight. */
const TAB_PEEK = 48;

function Hero({ s, phone, drawn }: { s: FormState; phone: boolean; drawn: boolean }) {
  const title = usePageTitle();
  const { draft, source } = s;
  const { lists } = source;
  const marks = source.paper ? (paperOf(source.paper)?.marks ?? 0) : totalMarks(draft);
  const facts = [labelOf(lists.classes, draft.classId), labelOf(lists.subjects, draft.subject), labelOf(lists.topics, draft.topic), marks > 0 ? `${marks} marks` : ''].filter(Boolean);
  return (
    <View style={styles.hero}>
      {source.art && drawn ? <Image source={source.art} decorative style={styles.art} contentFit="cover" contentPosition="right" /> : null}
      <View style={[styles.heroText, !drawn && styles.heroTextAlone, phone && styles.heroTextPhone]}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, title]} {...PAGE_TITLE}>
            {draft.title.trim() || 'Create Learning Activity'}
          </Text>
          <View style={styles.status}>
            <Text style={styles.statusText}>{source.status === 'draft' ? 'Draft' : 'Published'}</Text>
          </View>
        </View>
        <Text style={styles.facts}>{facts.length > 0 ? facts.join('   •   ') : 'Design meaningful learning experiences that develop understanding, critical thinking and independent application.'}</Text>
      </View>
    </View>
  );
}

const SAVED: Readonly<Record<SaveState, { readonly says: string; readonly color: string }>> = {
  saved: { says: 'Draft saved', color: Maple.successText },
  saving: { says: 'Saving…', color: Maple.secondary },
  changed: { says: 'Not saved yet', color: Maple.secondary },
  failed: { says: 'Not saved', color: Maple.errorText },
};

function SaveBar({ s, stacked }: { s: FormState; stacked: boolean }) {
  const { color } = SAVED[s.source.saved];
  // A published activity has no draft: what is saved is what learners see.
  const says = s.source.saved === 'saved' && s.source.status !== 'draft' ? 'Saved' : SAVED[s.source.saved].says;
  return (
    <View style={[ui.card, styles.bar, stacked && styles.barStacked]}>
      <View style={[ui.row, ui.grow]} accessibilityLiveRegion="polite">
        <Icon name={s.source.saved === 'failed' ? 'alert' : 'cloud'} size={26} color={color} />
        <Text style={[styles.saved, { color }]}>{s.source.saved === 'failed' && s.source.why ? `${says}: ${s.source.why}` : says}</Text>
        {s.source.saved === 'failed' ? <PageButton look="quiet" label="Try again" onPress={s.source.actions.retry} /> : null}
      </View>
      <View style={[ui.wrap, styles.buttons]}>
        {s.source.paper ? null : <PageButton look="quiet" icon="eye" label="Preview as learner" onPress={() => s.setDrawer('preview')} />}
        <PageButton label="Review & publish" forward disabled={s.tab === 'review'} onPress={() => s.setTab('review')} />
      </View>
    </View>
  );
}

function Tabs({ s }: { s: FormState }) {
  const strip = useRef<ComponentRef<typeof ScrollView>>(null);
  const showTab = (left: number) => strip.current?.scrollTo({ x: Math.max(0, left - TAB_PEEK), animated: false });
  return (
    <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabRow} accessibilityRole="tablist" accessibilityLabel="Parts of the activity">
      {tabsOf(s.source).map((t, i) => {
        const on = t.key === s.tab;
        const done = s.ticked.includes(t.key);
        return (
          <Fragment key={t.key}>
            {i > 0 ? <View style={styles.divider} /> : null}
            <View key={on ? 'on' : 'off'} style={styles.tabCell} onLayout={on ? (e) => showTab(e.nativeEvent.layout.x) : undefined}>
              <Tap role="tab" selected={on} label={done ? `${t.label}, complete` : t.label} onPress={() => s.setTab(t.key)} style={styles.tab}>
                <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
                {done ? <Icon name="tick" size={18} color={Maple.successText} strokeWidth={3} /> : null}
                {on ? <View style={styles.tabUnder} /> : null}
              </Tap>
            </View>
          </Fragment>
        );
      })}
    </ScrollView>
  );
}

export function FormHead({ s, phone, drawn, stacked }: { s: FormState; phone: boolean; drawn: boolean; stacked: boolean }) {
  return (
    <View style={styles.head}>
      <Head>
        <title>{`${s.draft.title.trim() || 'Create activity'} · Maple`}</title>
      </Head>
      <Crumbs items={[{ label: 'Assignments', href: '/teach/assignments' }, { label: 'Create activity', here: true }]} />
      <Hero s={s} phone={phone} drawn={drawn} />
      <SaveBar s={s} stacked={stacked} />
      <Tabs s={s} />
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: Space.sm },
  hero: { borderRadius: Radii.card, backgroundColor: Maple.navy, overflow: 'hidden', justifyContent: 'center' },
  art: { position: 'absolute', right: 0, top: 0, bottom: 0, aspectRatio: ART_SHAPE },
  heroText: { gap: Space.sm, paddingHorizontal: Space.xxl, paddingVertical: Space.xl, maxWidth: '62%' },
  heroTextAlone: { maxWidth: '100%' },
  heroTextPhone: { paddingHorizontal: Space.md, paddingVertical: Space.lg },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Space.lg, rowGap: Space.xs },
  title: { color: Maple.white },
  status: { paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.controlLarge, backgroundColor: Maple.goldSoft },
  statusText: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  facts: { ...TypeScale.body, fontWeight: '500', color: Maple.white },
  bar: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.sm },
  barStacked: { flexDirection: 'column', alignItems: 'stretch' },
  saved: { ...TypeScale.cardTitle, fontWeight: '700' },
  buttons: { gap: Space.sm },
  tabs: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: Maple.border },
  tabRow: { alignItems: 'center' },
  tabCell: { flexDirection: 'row' },
  divider: { width: 1, height: 20, backgroundColor: Maple.borderStrong },
  tab: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.large, paddingHorizontal: Space.xl },
  tabText: { ...TypeScale.body, fontWeight: '500', color: Maple.body },
  tabTextOn: { fontWeight: '700', color: Maple.navy },
  tabUnder: { position: 'absolute', left: Space.sm, right: Space.sm, bottom: 0, height: TabIndicator.thickness, borderTopLeftRadius: Radii.control, borderTopRightRadius: Radii.control, backgroundColor: Maple.navy },
});
