import { Image, type Picture } from '@/components/picture';
import { router } from 'expo-router';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { LanguageMenu } from '@/components/shell/LanguageMenu';
import type { IconName } from '@/lib/icons';
import { useClasses } from '@/lib/school/queries';
import { useSwitcher } from '@/lib/switcher-context';
import type { TeacherDest } from '@/lib/teacher-home';
import { openMenuPage } from '@/lib/menu-nav';

import { BLUE, BODY, INK, LINE, RED } from './TeacherParts';
import { Maple } from '@/constants/maple';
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
      else openMenuPage('/teach/learners');
    },
    [first],
  );
}

export type TopTab = 'Home' | 'Classes' | 'Students' | 'Assignments' | 'Library' | 'Analytics' | 'Earnings' | 'Studio' | 'Calendar' | 'Live';

export const TABS: readonly { label: TopTab; icon: IconName; go: TeacherDest }[] = [
  { label: 'Home', icon: 'home', go: '/' },
  { label: 'Classes', icon: 'book', go: '/teach/class-spaces' },
  { label: 'Students', icon: 'people', go: '/teach/learners' as TeacherDest },
  { label: 'Assignments', icon: 'clipboard', go: '/teach/assignments' as TeacherDest },
  { label: 'Library', icon: 'folder', go: '/teach/library' as TeacherDest },
  { label: 'Analytics', icon: 'chart', go: 'analytics' },
  { label: 'Earnings', icon: 'wallet', go: '/teach/earnings' },
  { label: 'Studio', icon: 'sparkle', go: '/teach/studio' },
];

export const CALENDAR_TABS: readonly { label: TopTab; icon: IconName; go: TeacherDest }[] = [
  { label: 'Home', icon: 'home', go: '/' },
  { label: 'Classes', icon: 'book', go: '/teach/class-spaces' },
  { label: 'Students', icon: 'people', go: '/teach/learners' as TeacherDest },
  { label: 'Assignments', icon: 'clipboard', go: '/teach/assignments' as TeacherDest },
  { label: 'Studio', icon: 'sparkle', go: '/teach/studio' },
  { label: 'Calendar', icon: 'calendar', go: '/teach/calendar' },
  { label: 'Library', icon: 'folder', go: '/teach/library' as TeacherDest },
  { label: 'Analytics', icon: 'chart', go: 'analytics' },
  { label: 'Earnings', icon: 'wallet', go: '/teach/earnings' },
];

export const LIVE_TABS: readonly { label: TopTab; icon: IconName; go: TeacherDest }[] = [
  { label: 'Home', icon: 'home', go: '/' },
  { label: 'Classes', icon: 'book', go: '/teach/class-spaces' },
  { label: 'Students', icon: 'people', go: '/teach/learners' as TeacherDest },
  { label: 'Assignments', icon: 'clipboard', go: '/teach/assignments' as TeacherDest },
  { label: 'Studio', icon: 'sparkle', go: '/teach/studio' },
  { label: 'Calendar', icon: 'calendar', go: '/teach/calendar' },
  { label: 'Live', icon: 'screen', go: '/teach/host' },
  { label: 'Analytics', icon: 'chart', go: 'analytics' },
  { label: 'Earnings', icon: 'wallet', go: '/teach/earnings' },
];

/** Who the frame shows in its header: name, photo, unread alerts and mode (as the reference prints it). */
export interface TeacherMe {
  name: string;
  avatar: Picture;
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
    <Pressable style={styles.logo} onPress={() => openMenuPage('/')} accessibilityRole="link">
      <MapleLogo markStyle={small ? styles.leafSmall : styles.leaf} markOnly={markOnly} />
    </Pressable>
  );
}

export const TEACHER_SEARCH_TARGETS: readonly { label: string; section: string; go: TeacherDest }[] = [
  { label: 'Dashboard', section: 'Teacher', go: '/' },
  { label: 'Classes & Class Spaces', section: 'Teacher', go: '/teach/class-spaces' },
  { label: 'Students & Mastery Heatmap', section: 'Teacher', go: '/teach/learners' },
  { label: 'Assignments Hub', section: 'Teacher', go: '/teach/assignments' },
  { label: 'Create Assignment', section: 'Teacher', go: '/teach/assignments/new' },
  { label: 'Marking & SpeedGrader', section: 'Teacher', go: '/teach/grading' },
  { label: 'Schedule & Calendar', section: 'Teacher', go: '/teach/calendar' },
  { label: 'Schedule a Live Session', section: 'Teacher', go: '/teach/new-session' },
  { label: 'Attendance Register', section: 'Teacher', go: '/teach/attendance' },
  { label: 'Live Host Console', section: 'Teacher', go: '/teach/host' },
  { label: 'AI Subject Studio', section: 'Create', go: '/teach/studio' },
  { label: 'Subject Builder', section: 'Create', go: '/teach/course-editor' },
  { label: 'Shorts Creator', section: 'Create', go: '/teach/shorts' },
  { label: 'Resource Library', section: 'Grow & Share', go: '/teach/library' },
  { label: 'Storefront', section: 'Grow & Share', go: '/teach/storefront' },
  { label: 'Earnings & Payouts', section: 'Grow & Share', go: '/teach/earnings' },
  { label: 'Verification & KYC', section: 'Grow & Share', go: '/teach/verification' },
  { label: 'Messages', section: 'Communication', go: '/messages' },
  { label: 'School Network', section: 'Community', go: '/network/teaching' },
];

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
  const [query, setQuery] = useState('');
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return TEACHER_SEARCH_TARGETS.filter((t) => `${t.label} ${t.section} ${String(t.go)}`.toLowerCase().includes(q)).slice(0, 7);
  }, [query]);
  const jump = (dest: TeacherDest) => {
    setQuery('');
    go(dest);
  };
  const tabs =
    tabsVariant === 'live'
      ? LIVE_TABS
      : tabsVariant === 'calendar' || active === 'Calendar'
        ? CALENDAR_TABS
        : TABS;
  return (
    <View style={[styles.bar, styles.barLayer]}>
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
      <View style={styles.searchWrap}>
        <View style={styles.search}>
          <Icon name="search" size={15} color={BODY} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => {
              if (matches[0]) jump(matches[0].go);
            }}
            placeholder={placeholder}
            placeholderTextColor={Maple.secondary}
            accessibilityLabel="Search"
          />
          {tabsVariant === 'live' ? null : <Text style={styles.kbd}>⌘K</Text>}
        </View>
        {query.trim() ? (
          <View style={styles.jumpMenu}>
            {matches.length === 0 ? (
              <Text style={styles.jumpEmpty}>No matching Teacher pages</Text>
            ) : (
              matches.map((m) => (
                <Pressable key={`${m.label}-${String(m.go)}`} style={styles.jumpRow} onPress={() => jump(m.go)} accessibilityRole="link">
                  <Text style={styles.jumpLabel}>{m.label}</Text>
                  <Text style={styles.jumpSection}>{m.section}</Text>
                </Pressable>
              ))
            )}
          </View>
        ) : null}
      </View>
      <LanguageMenu style={styles.lang}>
        <Icon name="globe" size={18} color={INK} />
        <Text style={styles.langText}>English</Text>
        <Icon name="chevronDown" size={12} color={INK} />
      </LanguageMenu>
      <Bell count={me.notifications} />
      <Pressable style={styles.me} onPress={switcher?.open} accessibilityRole="button" accessibilityHint="Opens the mode switcher" testID="signed-in-person">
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

export const TEACHER_MAIN_NAV: readonly SideItem[] = [
  { label: 'Dashboard', icon: 'home', go: '/' },
  { label: 'Classes', icon: 'book', go: '/teach/class-spaces' },
  { label: 'Students', icon: 'people', go: '/teach/learners' as TeacherDest },
  { label: 'Assignments', icon: 'clipboard', go: '/teach/assignments' as TeacherDest },
  { label: 'Marking', icon: 'check', go: '/teach/grading' as TeacherDest },
  { label: 'Calendar', icon: 'calendar', go: '/teach/calendar' },
  { label: 'Attendance', icon: 'qr', go: '/teach/attendance' },
  { label: 'Live', icon: 'screen', go: '/teach/host' },
  { label: 'Messages', icon: 'chat', go: '/messages' },
  { label: 'Analytics', icon: 'chart', go: 'analytics' },
  { label: 'Earnings', icon: 'wallet', go: '/teach/earnings' },
];

export const DEFAULT_GROW_NAV: readonly SideItem[] = [
  { label: 'AI Studio', icon: 'sparkle', go: '/teach/studio' },
  { label: 'Subject Builder', icon: 'edit', go: '/teach/course-editor' },
  { label: 'Shorts Creator', icon: 'play', go: '/teach/shorts' },
  { label: 'Library', icon: 'book', go: '/teach/library' as TeacherDest },
  { label: 'Storefront', icon: 'grid', go: '/teach/storefront' },
  { label: 'Verification', icon: 'shield', go: '/teach/verification' },
  { label: 'School Network', icon: 'globe', go: '/network/teaching' },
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

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: { height: TEACHER_BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, borderRadius: 10, backgroundColor: Maple.surface, borderWidth: 1, borderColor: LINE },
  barLayer: { zIndex: 40 },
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
  searchWrap: { flex: 1, minWidth: 120, position: 'relative', zIndex: 50 },
  search: { height: 34, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, borderRadius: 8, backgroundColor: Maple.blueSoft, borderWidth: 1, borderColor: LINE },
  searchInput: { flex: 1, minWidth: 0, height: 32, paddingVertical: 0, fontSize: 11, color: INK },
  jumpMenu: { position: 'absolute', top: 40, left: 0, right: 0, borderRadius: 8, borderWidth: 1, borderColor: LINE, backgroundColor: Maple.surface, paddingVertical: 4, zIndex: 60 },
  jumpRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 7 },
  jumpLabel: { fontSize: 12, fontWeight: '600', color: INK },
  jumpSection: { fontSize: 10.5, color: BODY },
  jumpEmpty: { paddingHorizontal: 10, paddingVertical: 8, fontSize: 11.5, color: BODY },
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
});
