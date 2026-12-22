import { Image } from '@/components/picture';
import { type Href, router } from 'expo-router';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { LanguageMenu } from '@/components/shell/LanguageMenu';
import type { IconName } from '@/lib/icons';
import { useClasses } from '@/lib/school/queries';
import { useSwitcher } from '@/lib/switcher-context';
import type { TeacherDest } from '@/lib/teacher-home';
import { openMenuPage } from '@/lib/menu-nav';
import { hiddenInWorkspace } from '@/lib/navigation';
import { analyticsTarget, workspaceCapabilities } from '@/lib/teacher-workspace';
import { useChosenWorkspace, useTeacherWorkspaces } from '@/components/shell/use-teacher-menu';

import { BLUE, BODY, INK, LINE, RED } from './TeacherParts';
import { Maple } from '@/constants/maple';
import { MapleLogo } from '@/components/brand/MapleLogo';
import { initialsOf } from '@/features/command/kit/CommandFrame';
import { Overlay } from '@/constants/palette';


/** The teacher top bar's height at the designs' scale. */
export const TEACHER_BAR_HEIGHT = 62;

/**
 * Follows a teacher link. "analytics" needs one class of the chosen workspace: it opens that class's learners view,
 * the Students page to choose among several, or Classes (with its empty state) when the workspace has none.
 */
export function useTeacherGo(): (dest: TeacherDest) => void {
  const classes = useClasses();
  const target = analyticsTarget(classes.data, useChosenWorkspace());
  return useCallback(
    (dest: TeacherDest) => {
      if (dest !== 'analytics') {
        openMenuPage(dest);
        return;
      }
      if (target.kind === 'class') router.push({ pathname: '/learners/[id]', params: { id: String(target.id), title: target.title } });
      else openMenuPage(target.kind === 'choose' ? ('/teach/learners' as Href) : '/teach/class-spaces');
    },
    [target],
  );
}

/** A teacher design's own menu entries without those the chosen workspace or school role capabilities leave out. */
function useWorkspaceItems<T extends { go: TeacherDest }>(items: readonly T[]): readonly T[] {
  const workspace = useChosenWorkspace();
  const caps = workspaceCapabilities(useTeacherWorkspaces(true), workspace);
  return items.filter((i) => typeof i.go !== 'string' || !hiddenInWorkspace(i.go, workspace, caps));
}

export type TopTab = 'Home' | 'Classes' | 'Students' | 'Assignments' | 'Library' | 'Analytics' | 'Earnings' | 'Studio' | 'Calendar' | 'Live';

export const TEACHER_TOP_TABS: readonly { label: TopTab; icon: IconName; go: TeacherDest }[] = [
  { label: 'Home', icon: 'home', go: '/' },
  { label: 'Classes', icon: 'book', go: '/teach/class-spaces' },
  { label: 'Students', icon: 'people', go: '/teach/learners' as TeacherDest },
  { label: 'Assignments', icon: 'clipboard', go: '/teach/assignments' as TeacherDest },
  { label: 'Library', icon: 'folder', go: '/teach/library' as TeacherDest },
  { label: 'Analytics', icon: 'chart', go: 'analytics' },
  { label: 'Earnings', icon: 'wallet', go: '/teach/earnings' },
  { label: 'Studio', icon: 'sparkle', go: '/teach/studio' },
];

export const TEACHER_CALENDAR_TABS: readonly { label: TopTab; icon: IconName; go: TeacherDest }[] = [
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

export const TEACHER_LIVE_TABS: readonly { label: TopTab; icon: IconName; go: TeacherDest }[] = [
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
  /** Their picture: the sample's in design builds, their account photo in real ones; without one the chip shows their initials. */
  avatar?: number | { uri: string };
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
  const [searchFocused, setSearchFocused] = useState(false);
  const tabs = useWorkspaceItems(
    tabsVariant === 'live'
      ? TEACHER_LIVE_TABS
      : tabsVariant === 'calendar' || active === 'Calendar'
        ? TEACHER_CALENDAR_TABS
        : TEACHER_TOP_TABS,
  );
  const allSearchTargets = useWorkspaceItems([...TEACHER_MAIN_NAV, ...DEFAULT_GROW_NAV]);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return allSearchTargets.filter((item) => item.label.toLowerCase().includes(q)).slice(0, 6);
  }, [query, allSearchTargets]);

  const submitSearch = () => {
    const q = query.trim();
    if (!q) return;
    if (matches.length > 0) {
      go(matches[0].go);
      setQuery('');
      setSearchFocused(false);
      return;
    }
    setSearchFocused(false);
    router.push({ pathname: '/teach/library', params: { q } } as Href);
  };

  return (
    <View style={styles.bar}>
      <Logo />
      <View role="navigation" accessibilityLabel="Main menu">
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
      </View>
      <View style={styles.searchWrap}>
        <View style={styles.search}>
          <Icon name="search" size={15} color={BODY} />
          <TextInput
            style={styles.searchInput}
            placeholder={placeholder}
            placeholderTextColor={Maple.secondary}
            value={query}
            onChangeText={setQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 150)}
            onSubmitEditing={submitSearch}
            returnKeyType="search"
            accessibilityLabel="Search"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={6} accessibilityRole="button" accessibilityLabel="Clear search">
              <Icon name="close" size={13} color={BODY} />
            </Pressable>
          ) : tabsVariant === 'live' ? null : (
            <Text style={styles.kbd}>⌘K</Text>
          )}
        </View>
        {searchFocused && matches.length > 0 ? (
          <View style={styles.searchDrop}>
            {matches.map((m) => (
              <Pressable
                key={m.label}
                style={styles.searchRow}
                onPress={() => {
                  go(m.go);
                  setQuery('');
                  setSearchFocused(false);
                }}
                accessibilityRole="button">
                <Icon name={m.icon} size={14} color={BLUE} />
                <Text style={styles.searchRowText}>{m.label}</Text>
              </Pressable>
            ))}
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
        {me.avatar !== undefined ? (
          <Image decorative source={me.avatar} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.initials]}>
            <Text style={styles.initialsText}>{initialsOf(me.name)}</Text>
          </View>
        )}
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
export function TeacherSideNav({ title, items: all, active, onItem, dense = false, children }: SideNavProps) {
  const go = useTeacherGo();
  const items = useWorkspaceItems(all);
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
      <View style={styles.sideList} role="navigation" accessibilityLabel="Main menu">
        {items.map((n) => {
          const on = n.label === active;
          return (
            <Pressable key={n.label} style={[styles.sideItem, dense && styles.sideItemDense, on && styles.sideOn]} onPress={() => pick(n)} accessibilityRole="link" accessibilityState={{ selected: on }} aria-current={on ? 'page' : undefined}>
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
  { label: 'Calendar', icon: 'calendar', go: '/teach/calendar' },
  { label: 'Live', icon: 'screen', go: '/teach/host' },
  { label: 'Analytics', icon: 'chart', go: 'analytics' },
  { label: 'Earnings', icon: 'shield', go: '/teach/earnings' },
];

export const DEFAULT_GROW_NAV: readonly SideItem[] = [
  { label: 'Storefront', icon: 'grid', go: '/teach/storefront' },
  { label: 'Promotions', icon: 'send', go: '/teach/storefront?section=promotions' as TeacherDest },
  { label: 'Reviews', icon: 'star', go: '/teach/storefront?section=reviews' as TeacherDest },
  { label: 'Library', icon: 'book', go: '/teach/library' as TeacherDest },
  { label: 'Verification', icon: 'shield', go: '/teach/verification' },
  { label: 'Settings', icon: 'settings', go: '/teach/storefront?section=settings' as TeacherDest },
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
  const mainItems = useWorkspaceItems(TEACHER_MAIN_NAV);
  const shownGrowItems = useWorkspaceItems(growItems);
  const renderList = (items: readonly SideItem[]) =>
    items.map((n) => {
      const on = n.label === active;
      return (
        <Pressable
          key={n.label}
          style={[styles.growSideItem, on && styles.sideOn]}
          onPress={() => go(n.go)}
          accessibilityRole="link"
          accessibilityState={{ selected: on }}
          aria-current={on ? 'page' : undefined}>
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
      <View style={styles.growList}>{renderList(mainItems)}</View>
      <View style={styles.growDivider} />
      <Text style={styles.growHeading}>Grow & Share</Text>
      <View style={styles.growList}>{renderList(shownGrowItems)}</View>
      <View style={styles.flex} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: { height: TEACHER_BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, borderRadius: 10, backgroundColor: Maple.surface, borderWidth: 1, borderColor: LINE, zIndex: 20 },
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
  searchWrap: { flex: 1, minWidth: 120, position: 'relative', zIndex: 30 },
  search: { height: 34, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, borderRadius: 8, backgroundColor: Maple.blueSoft, borderWidth: 1, borderColor: LINE },
  searchDrop: {
    position: 'absolute',
    top: 38,
    left: 0,
    right: 0,
    borderRadius: 8,
    backgroundColor: Maple.surface,
    borderWidth: 1,
    borderColor: LINE,
    paddingVertical: 4,
    shadowColor: Maple.navyDeep,
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8 },
  searchRowText: { fontSize: 12.5, fontWeight: '600', color: INK },
  searchInput: { flex: 1, minWidth: 0, height: 32, paddingVertical: 0, fontSize: 11, color: INK },
  kbd: { fontSize: 10, fontWeight: '600', color: BODY, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, backgroundColor: Maple.blueSelected },
  lang: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  langText: { fontSize: 12.5, fontWeight: '600', color: INK },
  badge: { position: 'absolute', top: -6, right: -7, minWidth: 16, height: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderRadius: 8, backgroundColor: RED },
  badgeText: { fontSize: 10, fontWeight: '700', color: Maple.surface },
  me: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 6 },
  avatar: { width: 38, height: 38, borderRadius: 19 },
  initials: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSoft },
  initialsText: { fontSize: 14, fontWeight: '800', color: INK },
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
