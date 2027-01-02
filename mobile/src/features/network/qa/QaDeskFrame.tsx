/**
 * Q&A with Learners' wide-screen frame (the Dec 2026 desktop mockup): a navy sidebar with the network's
 * name, the teacher's menu under four headings, the days left of their free month with Choose a plan,
 * and Settings; and a white top bar with the menu button, search with its ⌘K hint, alerts, messages and
 * the signed-in teacher. Sizes are the mockup's at 1x.
 */
import { router, type Href } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { MapleLogo } from '@/components/brand/MapleLogo';
import { Icon } from '@/components/icon';
import { Image, type Picture } from '@/components/picture';
import { MAIN_ID } from '@/components/shell/skip-target';
import { Tap } from '@/components/ui';
import type { NavItem, NavSection } from '@/lib/network/feed';

import { Overlay } from '@/constants/palette';
import { Qa } from './qa-style';

export interface QaPerson {
  name: string;
  role: string;
  avatar: Picture;
}

interface QaDeskFrameProps {
  person: QaPerson;
  sections: readonly NavSection[];
  active: string;
  /** Days left of the free month, or null once paid. */
  trialDays: number | null;
  children: ReactNode;
}

const RAIL = 238;
const TOP_BAR = 58;

function NavRow({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Tap onPress={() => router.push(item.href as Href)} selected={active} style={[s.item, active && s.itemActive]} hoverStyle={!active && s.itemHover}>
      <Icon name={item.icon} size={18} color={Qa.onNavy} strokeWidth={1.8} />
      <Text style={s.itemLabel} numberOfLines={2}>
        {item.label}
      </Text>
      {item.count ? (
        <View style={[s.badge, active && s.badgeActive]}>
          <Text style={s.badgeText}>{item.count}</Text>
        </View>
      ) : null}
    </Tap>
  );
}

function Rail({ sections, active, trialDays }: Pick<QaDeskFrameProps, 'sections' | 'active' | 'trialDays'>) {
  return (
    <View style={s.rail}>
      <View style={s.brand}>
        <MapleLogo onDark markOnly size={46} />
        <View>
          <Text style={s.brandName}>Maple</Text>
          <Text style={s.brandSub}>School Network</Text>
        </View>
      </View>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={s.flex} contentContainerStyle={s.menu} showsVerticalScrollIndicator={false} role="navigation" accessibilityLabel="Network">
        {sections.map((sec) => (
          <View key={sec.title} style={s.section}>
            <Text style={s.sectionTitle}>{sec.title?.toUpperCase()}</Text>
            {sec.items.map((item) => (
              <NavRow key={item.key} item={item} active={item.key === active} />
            ))}
          </View>
        ))}
      </ScrollView>
      {trialDays != null ? (
        <View style={s.trial}>
          <View style={s.trialRow}>
            <Icon name="calendar" size={17} color={Qa.onNavy} />
            <Text style={s.trialText}>{trialDays === 1 ? '1 day left in trial' : `${trialDays} days left in trial`}</Text>
          </View>
          <Tap onPress={() => router.push('/plans')} label="Choose a plan" style={s.trialButton} hoverStyle={s.trialButtonHover}>
            <Text style={s.trialButtonText}>Choose a plan</Text>
          </Tap>
        </View>
      ) : null}
      <Tap onPress={() => router.push('/teach/storefront?section=settings' as Href)} label="Settings" style={s.settings} hoverStyle={s.itemHover}>
        <Icon name="settings" size={18} color={Qa.onNavy} />
        <Text style={s.itemLabel}>Settings</Text>
      </Tap>
    </View>
  );
}

function TopBar({ person }: { person: QaPerson }) {
  const [query, setQuery] = useState('');
  const search = () => {
    const q = query.trim();
    if (q) router.push(`/search?q=${encodeURIComponent(q)}` as Href);
  };
  return (
    <View style={s.top}>
      <Tap onPress={() => router.push('/network/teaching')} label="Open School Network home" style={s.topIcon}>
        <Icon name="menu" size={22} color={Qa.ink} />
      </Tap>
      <View style={s.search}>
        <Icon name="search" size={17} color={Qa.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={search}
          placeholder="Search classes, resources, and discussions"
          placeholderTextColor={Qa.muted}
          style={s.searchInput}
          accessibilityLabel="Search classes, resources, and discussions"
          returnKeyType="search"
        />
        <View style={s.kbd}>
          <Text style={s.kbdText}>⌘ K</Text>
        </View>
      </View>
      <View style={s.flex} />
      <Tap onPress={() => router.push('/inbox')} label="Notifications" style={s.topIcon}>
        <Icon name="bell" size={22} color={Qa.ink} />
        <View style={s.dot} />
      </Tap>
      <Tap onPress={() => router.push('/messages')} label="Messages" style={s.topIcon}>
        <Icon name="chat" size={22} color={Qa.ink} />
      </Tap>
      <View style={s.topRule} />
      <Tap onPress={() => router.push('/teach/storefront' as Href)} label={`${person.name}, ${person.role}`} style={s.account}>
        <Image decorative source={person.avatar} style={s.avatar} contentFit="cover" />
        <View>
          <Text style={s.accountName}>{person.name}</Text>
          <Text style={s.accountRole}>{person.role}</Text>
        </View>
        <Icon name="chevronDown" size={18} color={Qa.ink} />
      </Tap>
    </View>
  );
}

export function QaDeskFrame({ person, sections, active, trialDays, children }: QaDeskFrameProps) {
  return (
    <View style={s.root}>
      <Rail sections={sections} active={active} trialDays={trialDays} />
      <View style={s.main}>
        <TopBar person={person} />
        <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={s.flex} contentContainerStyle={s.page} role="main" nativeID={MAIN_ID}>
          {children}
        </ScrollView>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row', backgroundColor: Qa.page },
  flex: { flex: 1 },
  rail: { width: RAIL, backgroundColor: Qa.navy, paddingBottom: 18 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 17, height: 88, marginBottom: 11 },
  brandName: { color: Qa.white, fontSize: 23, lineHeight: 25, fontWeight: '800', letterSpacing: -0.2 },
  brandSub: { color: Qa.white, fontSize: 16.5, lineHeight: 19, fontWeight: '700' },
  menu: { paddingHorizontal: 13 },
  section: { marginBottom: 18 },
  sectionTitle: { color: Qa.navLabel, fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 1.2, paddingLeft: 4, marginBottom: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 35, paddingLeft: 10, paddingRight: 8, borderRadius: 7, marginBottom: 2 },
  itemActive: { backgroundColor: Qa.blue },
  itemHover: { backgroundColor: Overlay.whiteA6 },
  itemLabel: { flex: 1, color: Qa.onNavy, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  badge: { minWidth: 21, height: 21, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: Qa.navyBadge },
  badgeActive: { backgroundColor: Qa.blueDeep },
  badgeText: { color: Qa.white, fontSize: 12, fontWeight: '700' },
  trial: { marginHorizontal: 13, marginTop: 8, padding: 13, gap: 11, borderRadius: 9, borderWidth: 1, borderColor: Qa.navyLine },
  trialRow: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  trialText: { color: Qa.white, fontSize: 14, fontWeight: '700' },
  trialButton: { height: 31, borderRadius: 6, backgroundColor: Qa.blue, alignItems: 'center', justifyContent: 'center' },
  trialButtonHover: { backgroundColor: Qa.blueDeep },
  trialButtonText: { color: Qa.white, fontSize: 14, fontWeight: '700' },
  settings: { flexDirection: 'row', alignItems: 'center', gap: 13, height: 36, marginTop: 4, marginHorizontal: 13, paddingLeft: 10, borderRadius: 7 },
  main: { flex: 1 },
  top: { height: TOP_BAR, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 22, paddingRight: 20, backgroundColor: Qa.white, borderBottomWidth: 1, borderBottomColor: Qa.line },
  topIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  dot: { position: 'absolute', top: 8, right: 10, width: 7, height: 7, borderRadius: 4, backgroundColor: Qa.red, borderWidth: 1, borderColor: Qa.white },
  // 586 wide as designed, giving way on a narrower window so the account button stays on screen (audit D-39).
  search: { width: 586, flexShrink: 1, minWidth: 220, height: 38, marginLeft: 16, flexDirection: 'row', alignItems: 'center', gap: 9, paddingLeft: 13, paddingRight: 6, borderRadius: 10, borderWidth: 1, borderColor: Qa.line, backgroundColor: Qa.white },
  searchInput: { flex: 1, height: 36, color: Qa.ink, fontSize: 14 },
  kbd: { paddingHorizontal: 7, height: 24, borderRadius: 6, backgroundColor: Qa.chip, justifyContent: 'center' },
  kbdText: { color: Qa.body, fontSize: 12, fontWeight: '600' },
  topRule: { width: 1, height: 30, backgroundColor: Qa.line, marginHorizontal: 12 },
  account: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4, paddingRight: 2, borderRadius: 8 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  accountName: { color: Qa.ink, fontSize: 15, lineHeight: 19, fontWeight: '700' },
  accountRole: { color: Qa.muted, fontSize: 13.5, lineHeight: 18 },
  page: { paddingLeft: 21, paddingRight: 18, paddingBottom: 28 },
});
