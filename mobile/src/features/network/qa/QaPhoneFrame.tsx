/**
 * Q&A with Learners' phone frame (the Dec 2026 mobile mockup): a header with back, the network's mark,
 * the page's name, alerts and the teacher, and a fixed bottom bar with Home, Classes, Q&A, Messages and
 * More (the rest of the teacher's menu).
 */
import { router, type Href } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapleLogo } from '@/components/brand/MapleLogo';
import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Tap } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import type { NavItem, NavSection } from '@/lib/network/feed';

import type { QaPerson } from './QaDeskFrame';
import { Qa } from './qa-style';

interface QaPhoneFrameProps {
  person: QaPerson;
  title: string;
  tabs: readonly NavItem[];
  sections: readonly NavSection[];
  active: string;
  children: ReactNode;
}

const back = () => (router.canGoBack() ? router.back() : router.replace('/network/teaching'));

function BottomTab({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Tap onPress={() => router.push(item.href as Href)} role="tab" selected={active} style={s.tab}>
      <View style={[s.tabPill, active && s.tabPillOn]}>
        <View>
          <Icon name={item.icon} size={24} color={active ? Qa.blueText : Qa.body} strokeWidth={1.8} />
          {/* On the tab's own page its count would only repeat what the page shows. */}
          {item.count && !active ? (
            <View style={s.tabBadge}>
              <Text style={s.tabBadgeText}>{item.count}</Text>
            </View>
          ) : null}
        </View>
        <Text style={[s.tabText, active && s.tabTextOn]}>{item.label}</Text>
      </View>
    </Tap>
  );
}

export function QaPhoneFrame({ person, title, tabs, sections, active, children }: QaPhoneFrameProps) {
  const [more, setMore] = useState(false);
  // The page draws the only bars on the screen, so it keeps clear of the notch and the home indicator.
  const insets = useSafeAreaInsets();
  return (
    <View style={s.root}>
      <View style={[s.head, { height: 52 + insets.top, paddingTop: insets.top }]}>
        <Tap onPress={back} label="Back" style={s.headIcon}>
          <Icon name="chevronLeft" size={24} color={Qa.ink} />
        </Tap>
        <View style={s.headRule} />
        <MapleLogo markOnly size={32} />
        <Text style={s.headTitle} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
        <Tap onPress={() => router.push('/inbox')} label="Notifications" style={s.headIcon}>
          <Icon name="bell" size={22} color={Qa.ink} />
          <View style={s.dot} />
        </Tap>
        <View style={s.headRule} />
        <Tap onPress={() => router.push('/teach/storefront' as Href)} label={`${person.name}, ${person.role}`} style={s.me}>
          <Image decorative source={person.avatar} style={s.avatar} contentFit="cover" />
          <Text style={s.meName}>{person.name}</Text>
        </Tap>
      </View>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={s.flex} contentContainerStyle={s.page}>
        {children}
      </ScrollView>
      <View style={[s.bar, { height: 64 + insets.bottom, paddingBottom: insets.bottom }]} accessibilityRole="tablist">
        {tabs.map((t) => (
          <BottomTab key={t.key} item={t} active={t.key === active} />
        ))}
        <Tap onPress={() => setMore(true)} label="More" role="tab" style={s.tab}>
          <View style={s.tabPill}>
            <Icon name="more" size={24} color={Qa.body} />
            <Text style={s.tabText}>More</Text>
          </View>
        </Tap>
      </View>
      <Sheet visible={more} title="School Network" onClose={() => setMore(false)}>
        {sections.map((sec) => (
          <View key={sec.title} style={s.moreSection}>
            <Text style={s.moreTitle}>{sec.title?.toUpperCase()}</Text>
            {sec.items.map((item) => (
              <Tap
                key={item.key}
                onPress={() => {
                  setMore(false);
                  router.push(item.href as Href);
                }}
                label={item.label}
                style={s.moreRow}>
                <Icon name={item.icon} size={18} color={Qa.body} />
                <Text style={s.moreText}>{item.label}</Text>
              </Tap>
            ))}
          </View>
        ))}
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Qa.page },
  flex: { flex: 1 },
  head: { height: 52, flexDirection: 'row', alignItems: 'center', paddingLeft: 12, paddingRight: 10, backgroundColor: Qa.white, borderBottomWidth: 1, borderBottomColor: Qa.line },
  headIcon: { width: 28, height: 40, alignItems: 'center', justifyContent: 'center' },
  headRule: { width: 1, height: 26, backgroundColor: Qa.line, marginHorizontal: 7 },
  headTitle: { flex: 1, color: Qa.ink, fontSize: 15.5, fontWeight: '800', letterSpacing: -0.2, marginLeft: 5 },
  dot: { position: 'absolute', top: 8, right: 6, width: 6, height: 6, borderRadius: 3, backgroundColor: Qa.red },
  me: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  avatar: { width: 30, height: 30, borderRadius: 15 },
  meName: { color: Qa.ink, fontSize: 14.5, fontWeight: '700' },
  page: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 24 },
  bar: { flexDirection: 'row', height: 64, paddingHorizontal: 6, paddingTop: 4, backgroundColor: Qa.white, borderTopWidth: 1, borderTopColor: Qa.line },
  tab: { flex: 1, alignItems: 'center' },
  tabPill: { alignItems: 'center', justifyContent: 'center', gap: 3, width: 58, height: 44, borderRadius: 10 },
  tabPillOn: { backgroundColor: Qa.blueSoft },
  tabText: { color: Qa.body, fontSize: 11.5, fontWeight: '500' },
  tabTextOn: { color: Qa.blueText, fontWeight: '700' },
  tabBadge: { position: 'absolute', top: -6, right: -9, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, backgroundColor: Qa.blue, alignItems: 'center', justifyContent: 'center' },
  tabBadgeText: { color: Qa.white, fontSize: 10, fontWeight: '700' },
  moreSection: { marginBottom: 10 },
  moreTitle: { color: Qa.muted, fontSize: 11, fontWeight: '700', letterSpacing: 1.1, marginBottom: 4 },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  moreText: { color: Qa.ink, fontSize: 15 },
});
