import { Image } from '@/components/picture';
import { type Href, router } from 'expo-router';
import { type ReactNode, useCallback } from 'react';
import { Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { LanguageMenu } from '@/components/shell/LanguageMenu';
import type { IconName } from '@/lib/icons';
import { useClasses } from '@/lib/school/queries';
import { useSwitcher } from '@/lib/switcher-context';
import type { TeacherDest } from '@/lib/teacher-home';
import { openMenuPage } from '@/lib/menu-nav';

import { BLUE, BODY, INK, LINE, RED } from './TeacherParts';
import { Maple } from '@/constants/maple';
import { isNarrowPhone } from '@/lib/layout';
import { MapleLogo } from '@/components/brand/MapleLogo';
import { Overlay } from '@/constants/palette';


/** The teacher top bar's height at the designs' scale. */
export const TEACHER_BAR_HEIGHT = 62;

/** Follows a teacher link. "analytics" opens the first class's learners view, or Classes when there is none yet. */
export function useTeacherGo(): (dest: TeacherDest) => void {
  const classes = useClasses();
  const first = classes.data?.[0];
  return useCallback(
    (dest: TeacherDest) => {
      if (dest !== 'analytics') {
        openMenuPage(dest);
        return;
      }
      if (first) router.push({ pathname: '/learners/[id]', params: { id: String(first.id), title: first.title } });
      else router.push('/learn/live');
    },
    [first],
  );
}

export type TopTab = 'Home' | 'Classes' | 'Students' | 'Assignments' | 'Library' | 'Analytics' | 'Earnings' | 'Studio' | 'Calendar' | 'Live';

const TABS: readonly { label: TopTab; icon: IconName; go: TeacherDest }[] = [
  { label: 'Home', icon: 'home', go: '/' },
  { label: 'Classes', icon: 'book', go: '/learn/live' },
  { label: 'Students', icon: 'people', go: '/teach/learners' as TeacherDest },
  { label: 'Assignments', icon: 'clipboard', go: '/teach/assignments/new' as TeacherDest },
  { label: 'Library', icon: 'folder', go: '/teach/library' as TeacherDest },
  { label: 'Analytics', icon: 'chart', go: 'analytics' },
  { label: 'Earnings', icon: 'wallet', go: '/teach/earnings' },
  { label: 'Studio', icon: 'sparkle', go: '/teach/studio' },
];

const CALENDAR_TABS: readonly { label: TopTab; icon: IconName; go: TeacherDest }[] = [
  { label: 'Home', icon: 'home', go: '/' },
  { label: 'Classes', icon: 'book', go: '/learn/live' },
  { label: 'Students', icon: 'people', go: '/teach/learners' as TeacherDest },
  { label: 'Assignments', icon: 'clipboard', go: '/teach/assignments/new' as TeacherDest },
  { label: 'Studio', icon: 'sparkle', go: '/teach/studio' },
  { label: 'Calendar', icon: 'calendar', go: '/teach/calendar' },
  { label: 'Library', icon: 'folder', go: '/teach/library' as TeacherDest },
  { label: 'Analytics', icon: 'chart', go: 'analytics' },
  { label: 'Earnings', icon: 'wallet', go: '/teach/earnings' },
];

const LIVE_TABS: readonly { label: TopTab; icon: IconName; go: TeacherDest }[] = [
  { label: 'Home', icon: 'home', go: '/' },
  { label: 'Classes', icon: 'book', go: '/teach/class-spaces' },
  { label: 'Students', icon: 'people', go: '/teach/learners' as TeacherDest },
  { label: 'Assignments', icon: 'clipboard', go: '/teach/assignments/new' as TeacherDest },
  { label: 'Studio', icon: 'sparkle', go: '/teach/studio' },
  { label: 'Calendar', icon: 'calendar', go: '/teach/calendar' },
  { label: 'Live', icon: 'screen', go: '/teach/host' },
  { label: 'Analytics', icon: 'chart', go: 'analytics' },
  { label: 'Earnings', icon: 'wallet', go: '/teach/earnings' },
];

/** Who the frame shows in its header: name, photo, unread alerts and mode (as the reference prints it). */
export interface TeacherMe {
  name: string;
  avatar: number;
  notifications: number;
  mode: string;
}

function Bell({ count, size = 22 }: { count: number; size?: number }) {
  return (
    <Pressable onPress={() => openMenuPage('/inbox')} accessibilityRole="button" accessibilityLabel={`Notifications, ${count} unread`} hitSlop={8}>
      <Icon name="bell" size={size} color={INK} />
      {count > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function Logo({ small = false, markOnly = false }: { small?: boolean; markOnly?: boolean }) {
  return (
    <Pressable style={styles.logo} onPress={() => openMenuPage('/')} accessibilityRole="link" accessibilityLabel="Maple home">
      <MapleLogo markStyle={small ? styles.leafSmall : styles.leaf} markOnly={markOnly} />
    </Pressable>
  );
}

/** The teacher references' top bar: logo, section tabs, search, language, alerts and the mode switcher. */
export function TeacherTopBar({
  active,
  me,
  placeholder,
  tabsVariant,
}: {
  active: TopTab | null;
  me: TeacherMe;
  placeholder: string;
  tabsVariant?: 'default' | 'calendar' | 'live';
}) {
  const go = useTeacherGo();
  const switcher = useSwitcher();
  const tabs =
    tabsVariant === 'live'
      ? LIVE_TABS
      : tabsVariant === 'calendar' || active === 'Calendar'
        ? CALENDAR_TABS
        : TABS;
  return (
    <View style={styles.bar}>
      <Logo />
      <View style={styles.tabs} accessibilityRole="tablist">
        {tabs.map((t) => {
          const on = t.label === active;
          return (
            <Pressable key={t.label} style={[styles.tab, on && styles.tabOn]} onPress={() => go(t.go)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
              <Icon name={t.icon} size={20} color={on ? BLUE : INK} />
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
              {on ? <View style={styles.tabLine} /> : null}
            </Pressable>
          );
        })}
      </View>
      <View style={styles.search}>
        <Icon name="search" size={15} color={BODY} />
        <TextInput style={styles.searchInput} placeholder={placeholder} placeholderTextColor={Maple.secondary} accessibilityLabel="Search" />
        {tabsVariant === 'live' ? null : <Text style={styles.kbd}>⌘K</Text>}
      </View>
      <LanguageMenu style={styles.lang}>
        <Icon name="globe" size={18} color={INK} />
        <Text style={styles.langText}>English</Text>
        <Icon name="chevronDown" size={12} color={INK} />
      </LanguageMenu>
      <Bell count={me.notifications} />
      <Pressable style={styles.me} onPress={switcher?.open} accessibilityRole="button" accessibilityLabel={`${me.name}, ${me.mode}. Switch mode`}>
        <Image decorative source={me.avatar} style={styles.avatar} />
        <View style={styles.meText}>
          <Text style={styles.meName} numberOfLines={1}>
            {me.name}
          </Text>
          <View style={styles.meRow}>
            <Text style={styles.meMode} numberOfLines={1}>
              {me.mode}
            </Text>
            <Icon name="chevronDown" size={11} color={BODY} />
          </View>
        </View>
      </Pressable>
    </View>
  );
}

export interface SideItem {
  label: string;
  icon: IconName;
  go: TeacherDest;
  badge?: number;
}

interface SideNavProps {
  title?: string;
  items: readonly SideItem[];
  active: string;
  /** Handles an item on the current page; return true to stop the usual navigation. */
  onItem?: (item: SideItem) => boolean;
  /** Smaller labels, for menus with long names such as the course builder's. */
  dense?: boolean;
  children?: ReactNode;
}

/** The left menu each teacher reference draws, with an optional heading and footer cards. */
export function TeacherSideNav({ title, items, active, onItem, dense = false, children }: SideNavProps) {
  const go = useTeacherGo();
  const pick = (n: SideItem) => {
    if (!onItem?.(n)) go(n.go);
  };
  return (
    <View style={[styles.side, dense && styles.sideDense]}>
      {title ? (
        <Text style={[styles.sideTitle, dense && styles.sideTitleDense]} accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      <View style={styles.sideList}>
        {items.map((n) => {
          const on = n.label === active;
          return (
            <Pressable key={n.label} style={[styles.sideItem, dense && styles.sideItemDense, on && styles.sideOn]} onPress={() => pick(n)} accessibilityRole="link" accessibilityState={{ selected: on }}>
              <Icon name={n.icon} size={18} color={on ? BLUE : Maple.body} />
              <Text style={[styles.sideText, dense && styles.sideTextDense, on && styles.sideTextOn]} numberOfLines={1}>
                {n.label}
              </Text>
              {n.badge ? (
                <View style={styles.sideBadge}>
                  <Text style={styles.badgeText}>{n.badge}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <View style={styles.flex} />
      {children}
    </View>
  );
}

const TEACHER_MAIN_NAV: readonly SideItem[] = [
  { label: 'Dashboard', icon: 'home', go: '/' },
  { label: 'Classes', icon: 'book', go: '/teach/class-spaces' },
  { label: 'Students', icon: 'people', go: '/teach/learners' as TeacherDest },
  { label: 'Assignments', icon: 'clipboard', go: '/teach/assignments/new' as TeacherDest },
  { label: 'Calendar', icon: 'calendar', go: '/teach/calendar' },
  { label: 'Live', icon: 'screen', go: '/teach/host' },
  { label: 'Analytics', icon: 'chart', go: 'analytics' },
  { label: 'Earnings', icon: 'shield', go: '/teach/earnings' },
];

const DEFAULT_GROW_NAV: readonly SideItem[] = [
  { label: 'Storefront', icon: 'grid', go: '/teach/storefront' },
  { label: 'Promotions', icon: 'send', go: '/teach/storefront' },
  { label: 'Reviews', icon: 'star', go: '/teach/storefront' },
  { label: 'Library', icon: 'book', go: '/teach/library' as TeacherDest },
  { label: 'Verification', icon: 'shield', go: '/teach/verification' },
  { label: 'Settings', icon: 'settings', go: '/teach/storefront' },
];

/** Two-section sidebar ("Teacher" + "Grow & Share") used by Storefront, Verification, Earnings, and Resource Library. */
export function TeacherGrowSideNav({
  active,
  growItems = DEFAULT_GROW_NAV,
  children,
}: {
  active: string;
  growItems?: readonly SideItem[];
  children?: ReactNode;
}) {
  const go = useTeacherGo();
  const renderList = (items: readonly SideItem[]) =>
    items.map((n) => {
      const on = n.label === active;
      return (
        <Pressable
          key={n.label}
          style={[styles.growSideItem, on && styles.sideOn]}
          onPress={() => go(n.go)}
          accessibilityRole="link"
          accessibilityState={{ selected: on }}>
          <Icon name={n.icon} size={15} color={on ? BLUE : Maple.body} />
          <Text style={[styles.growSideText, on && styles.sideTextOn]} numberOfLines={1}>
            {n.label}
          </Text>
        </Pressable>
      );
    });

  return (
    <View style={styles.growSide}>
      <Text style={styles.growHeading}>Teacher</Text>
      <View style={styles.growList}>{renderList(TEACHER_MAIN_NAV)}</View>
      <View style={styles.growDivider} />
      <Text style={styles.growHeading}>Grow & Share</Text>
      <View style={styles.growList}>{renderList(growItems)}</View>
      <View style={styles.flex} />
      {children}
    </View>
  );
}

/** The phone header from the references: menu, logo, alerts and the teacher's name. */
export function TeacherPhoneTop({ me }: { me: TeacherMe }) {
  const switcher = useSwitcher();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  return (
    <View style={[styles.phoneTop, { paddingTop: insets.top, height: 60 + insets.top }]}>
      <Pressable onPress={() => router.push('/more' as Href)} accessibilityRole="button" accessibilityLabel="Menu" hitSlop={8}>
        <Icon name="menu" size={22} color={INK} />
      </Pressable>
      <Logo small markOnly={isNarrowPhone(width)} />
      <View style={styles.flex} />
      <Bell count={me.notifications} size={21} />
      <Pressable style={styles.phoneMe} onPress={switcher?.open} accessibilityRole="button" accessibilityLabel={`${me.name}. Switch mode`}>
        <Image decorative source={me.avatar} style={styles.phoneAvatar} />
        <View style={styles.phoneText}>
          <Text style={styles.phoneName} numberOfLines={1}>{me.name}</Text>
          <Text style={styles.phoneMode} numberOfLines={1}>{me.mode}</Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: { height: TEACHER_BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, borderRadius: 10, backgroundColor: Maple.surface, borderWidth: 1, borderColor: LINE },
  logo: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  leaf: { width: 36, height: 38 },
  leafSmall: { width: 28, height: 30 },
  brand: { fontSize: 22, lineHeight: 24, fontWeight: '800', color: INK, letterSpacing: -0.4 },
  brandSub: { fontSize: 11.5, fontWeight: '600', color: INK },
  brandSmall: { fontSize: 16, lineHeight: 18, fontWeight: '800', color: INK },
  brandSubSmall: { fontSize: 7.5, fontWeight: '600', color: INK },
  tabs: { flexDirection: 'row', marginLeft: 6 },
  tab: { minWidth: 50, paddingHorizontal: 6, height: 60, alignItems: 'center', justifyContent: 'center', gap: 4 },
  tabOn: { backgroundColor: Maple.blueSoft },
  tabText: { fontSize: 10.5, color: INK, letterSpacing: -0.1 },
  tabTextOn: { color: BLUE, fontWeight: '600' },
  tabLine: { position: 'absolute', left: 8, right: 8, bottom: 0, height: 3, borderRadius: 2, backgroundColor: BLUE },
  search: { flex: 1, minWidth: 120, height: 34, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, borderRadius: 8, backgroundColor: Maple.blueSoft, borderWidth: 1, borderColor: LINE },
  searchInput: { flex: 1, minWidth: 0, height: 32, paddingVertical: 0, fontSize: 11, color: INK },
  kbd: { fontSize: 10, fontWeight: '600', color: BODY, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, backgroundColor: Maple.blueSelected },
  lang: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  langText: { fontSize: 12.5, fontWeight: '600', color: INK },
  badge: { position: 'absolute', top: -6, right: -7, minWidth: 16, height: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderRadius: 8, backgroundColor: RED },
  badgeText: { fontSize: 10, fontWeight: '700', color: Maple.surface },
  me: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 6 },
  avatar: { width: 38, height: 38, borderRadius: 19 },
  meName: { fontSize: 13, fontWeight: '700', color: INK },
  meText: { maxWidth: 112 },
  meRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  meMode: { flexShrink: 1, fontSize: 11, color: BODY },
  side: { width: 175, paddingVertical: 14, paddingHorizontal: 10, borderRadius: 10, backgroundColor: Overlay.whiteA70, borderWidth: 1, borderColor: LINE },
  sideTitle: { fontSize: 17, fontWeight: '800', color: INK, marginLeft: 8, marginBottom: 10 },
  sideTitleDense: { fontSize: 15 },
  sideList: { gap: 3 },
  sideItem: { height: 36, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, borderRadius: 8 },
  sideOn: { backgroundColor: Maple.blueSelected },
  sideText: { flex: 1, fontSize: 12.5, color: Maple.navy, letterSpacing: -0.2 },
  sideTextOn: { color: BLUE, fontWeight: '600' },
  sideTextDense: { fontSize: 11, letterSpacing: -0.35 },
  sideDense: { paddingHorizontal: 6 },
  sideItemDense: { gap: 8, paddingHorizontal: 7 },
  sideBadge: { minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: RED },
  growSide: { width: 158, paddingVertical: 12, paddingHorizontal: 8, borderRadius: 10, backgroundColor: Overlay.whiteA75, borderWidth: 1, borderColor: LINE },
  growHeading: { fontSize: 12.5, fontWeight: '800', color: INK, marginLeft: 8, marginBottom: 6 },
  growList: { gap: 2 },
  growSideItem: { height: 31, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 8, borderRadius: 7 },
  growSideText: { flex: 1, fontSize: 11.5, color: Maple.navy, letterSpacing: -0.1 },
  growDivider: { height: 1, backgroundColor: LINE, marginVertical: 9 },
  phoneTop: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, backgroundColor: Maple.surface, borderBottomWidth: 1, borderColor: LINE },
  phoneMe: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, minWidth: 0 },
  phoneAvatar: { width: 32, height: 32, borderRadius: 16 },
  phoneText: { maxWidth: 92, flexShrink: 1, minWidth: 0 },
  phoneName: { fontSize: 11.5, fontWeight: '700', color: INK },
  phoneMode: { fontSize: 9.5, color: BODY },
});
