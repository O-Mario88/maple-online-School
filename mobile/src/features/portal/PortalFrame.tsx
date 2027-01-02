import { Image, type Picture } from '@/components/picture';
import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import { type ComponentRef, type ReactNode, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Icon } from '@/components/icon';
import { RefScale } from '@/features/public/home/RefScale';
import { UnifiedSchoolSidebar } from '@/features/school/navigation/SchoolSidebar';
import { useCanOpen, useOptionalCanOpen } from '@/lib/access/use-role';
import type { IconName } from '@/lib/icons';
import { useSwitcher } from '@/lib/switcher-context';
import type { NavItem, PortalChild } from './portalTypes';
import { openMenuPage } from '@/lib/menu-nav';
import { isSchoolRefPath } from '@/lib/portal-frame';

import { FacePhoto, Initial } from './FacePhoto';
import { CountBadge } from './PortalParts';
import { BLUE, BODY, CANVAS, DESK_MIN_WIDTH, LINE, MUTED, NAVY, SELECT, WHITE } from './tokens';
import { FloatingTabBar } from '@/components/shell/FloatingTabBar';
import { useOptionalPortalMenu } from '@/components/shell/use-teacher-menu';
import { BAR_TEXT_MAX } from '@/lib/layout';
import { fitPhoneTabs, litTab, navFor, parentActiveLabel, type ParentKind, parentMenu, phoneTabSlots, type Portal, tabBar } from '@/lib/navigation';
import { Maple } from '@/constants/maple';
import { ScrollHost } from '@/components/shell/bring-into-view';
import { PageScroll } from '@/components/shell/PageScroll';
import { MapleLogo } from '@/components/brand/MapleLogo';
import { Overlay } from '@/constants/palette';
import { isServed } from '@/lib/served';
import { HIDDEN } from '@/lib/hidden';


const useSafeCanOpen = typeof useOptionalCanOpen === 'function' ? useOptionalCanOpen : useCanOpen;

/** The parent and school-admin desktop top bar's height at the designs' scale. */
export const PORTAL_TOP_HEIGHT = 86;

/** The Maple leaf and wordmark. */
export function Logo({ size = 'desk', markOnly = false }: { size?: 'desk' | 'phone'; markOnly?: boolean }) {
  const phone = size === 'phone';
  return (
    <Pressable style={styles.logo} onPress={() => openMenuPage('/')} accessibilityRole="link">
      <MapleLogo markStyle={phone ? styles.leafPhone : styles.leaf} markOnly={markOnly} />
    </Pressable>
  );
}

/** The alerts bell with its red count. */
export function Bell({ count, size = 26 }: { count: number; size?: number }) {
  return (
    <Pressable onPress={() => openMenuPage('/inbox')} accessibilityRole="button" accessibilityLabel={`Notifications, ${count} unread`} hitSlop={8}>
      <Icon name="bell" size={size} color={NAVY} />
      {count > 0 ? <CountBadge count={count} size={size * 0.72} style={styles.bellBadge} /> : null}
    </Pressable>
  );
}

/**
 * A desktop page: laid out at the window's width from DESK_MIN_WIDTH up; below that it keeps the
 * DESK_MIN_WIDTH layout and scales it down, so columns never squeeze.
 */
export function DeskHost({ children, minWidth = DESK_MIN_WIDTH }: { children: ReactNode; minWidth?: number }) {
  const { width } = useWindowDimensions();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const content = <ScrollHost.Provider value={scroll}>{children}</ScrollHost.Provider>;
  if (width >= minWidth) {
    return (
      <PageScroll ref={scroll} style={styles.canvas} contentContainerStyle={styles.canvasContent}>
        {content}
      </PageScroll>
    );
  }
  return (
    <PageScroll ref={scroll} style={styles.canvas}>
      <RefScale width={width} refWidth={minWidth}>
        {content}
      </RefScale>
    </PageScroll>
  );
}

/** The desktop sidebar: an optional heading ("Parent") over icon links, the current one tinted blue. */
export function SideNav({ heading, items, active }: { heading?: string; items: readonly NavItem[]; active: string }) {
  // Only the pages this account's role may open (a class teacher sees no Finance, say).
  const may = useCanOpen();
  return (
    <View style={styles.side} role="navigation" accessibilityLabel="Main menu">
      {heading ? <Text style={styles.sideHeading}>{heading}</Text> : null}
      {/* A menu item is only read as one inside a menu. */}
      <View style={styles.sideMenu} role="menu" aria-label="Pages" testID="side-menu">
        {items.filter((n) => may(n.href)).map((n) => {
          const on = n.label === active;
          return (
            <Pressable
              key={n.label}
              style={({ hovered }) => [styles.sideItem, on && styles.sideItemOn, hovered && !on && styles.sideItemHover]}
              onPress={() => openMenuPage(n.href as never)}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: on }}
              aria-current={on ? 'page' : undefined}
              accessibilityLabel={n.label}>
              <Icon name={n.icon} size={21} color={on ? BLUE : BODY} />
              <Text style={[styles.sideText, on && styles.sideTextOn]}>{n.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** A grey rounded search field with role-filtered instant portal route handoff when `items` are supplied. */
export function SearchField({ placeholder, style, items }: { placeholder: string; style?: object; items?: readonly NavItem[] }) {
  const [query, setQuery] = useState('');
  const may = useSafeCanOpen();
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !items?.length) return [];
    return items
      .filter((n) => n.href && (!may || may(n.href)) && `${n.label} ${n.href}`.toLowerCase().includes(q))
      .slice(0, 7);
  }, [items, may, query]);
  const jump = (href: string) => {
    setQuery('');
    router.push(href as never);
  };
  return (
    <View style={[styles.searchWrap, style]}>
      <View style={styles.search}>
        <Icon name="search" size={19} color={BODY} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => {
            if (matches[0]?.href) jump(matches[0].href);
          }}
          placeholder={placeholder}
          placeholderTextColor={MUTED}
          accessibilityLabel="Search"
        />
      </View>
      {query.trim() && items?.length ? (
        <View style={styles.jumpMenu}>
          {matches.length === 0 ? (
            <Text style={styles.jumpEmpty}>No matching pages</Text>
          ) : (
            matches.map((n) => (
              <Pressable key={`${n.label}-${n.href}`} style={styles.jumpRow} onPress={() => n.href && jump(n.href)} accessibilityRole="link">
                <Icon name={n.icon} size={16} color={BLUE} />
                <Text style={styles.jumpLabel}>{n.label}</Text>
              </Pressable>
            ))
          )}
        </View>
      ) : null}
    </View>
  );
}

/** The signed-in person at the right of the desktop top bar; opens the mode switcher. */
export function MeChip({ name, role, avatar, initial }: { name: string; role: string; avatar?: Picture; initial?: string }) {
  const switcher = useSwitcher();
  return (
    <Pressable style={styles.me} onPress={switcher?.open} accessibilityRole="button" accessibilityHint="Opens the mode switcher" testID="signed-in-person">
      {avatar ? <Image decorative source={avatar} style={styles.meAvatar} contentFit="cover" /> : <View {...HIDDEN}><Initial letter={initial ?? name[0]} size={46} /></View>}
      <View>
        <Text style={styles.meName}>{name}</Text>
        <Text style={styles.meRole}>{role}</Text>
      </View>
      <Icon name="chevronDown" size={16} color={BODY} />
    </Pressable>
  );
}

// The child being looked at, shared by every parent page and kept while moving between them.
let currentChild = 'daniel';
const childListeners = new Set<() => void>();

/** The child the parent pages show, and a setter; every page follows the same choice. */
export function useCurrentChild(): [string, (id: string) => void] {
  const id = useSyncExternalStore(
    (cb) => {
      childListeners.add(cb);
      return () => childListeners.delete(cb);
    },
    () => currentChild,
    () => currentChild,
  );
  return [id, setCurrentChild];
}

/** Chooses the child every parent page shows (one stable function, so effects can depend on it). */
function setCurrentChild(next: string): void {
  currentChild = next;
  childListeners.forEach((cb) => cb());
}

/** The parent top bar's child switcher: one pill per child, then "Add Child". Pills the bar has no room for scroll sideways. */
export function ChildPills({ list, compact = false }: { list: readonly PortalChild[]; compact?: boolean }) {
  const [current, setCurrent] = useCurrentChild();
  return (
    <View style={styles.pills}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pillScroll} contentContainerStyle={styles.pillRow} accessibilityRole="radiogroup" accessibilityLabel="Your children">
        {list.map((c) => {
          const on = c.id === current;
          return (
            <Pressable
              key={c.id}
              style={[styles.pill, compact && styles.pillCompact, on && styles.pillOn]}
              onPress={() => setCurrent(c.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}>
              <FacePhoto source={c.avatar} name={c.name} size={40} />
              <View>
                <Text style={styles.pillName}>{c.name}</Text>
                <Text style={styles.pillLevel}>{c.level}</Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
      {isServed('/claim-child') ? (
        <Pressable style={styles.addChild} onPress={() => router.push('/claim-child')} accessibilityRole="button" accessibilityLabel="Add Child">
          <Icon name="plus" size={20} color={BLUE} />
          <Text style={styles.addChildText}>Add Child</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** The parent references' desktop top bar. */
export function ParentTopBar({
  list,
  me,
  search,
}: {
  list: readonly PortalChild[];
  me: { name: string; mode: string; avatar: Picture; notifications: number };
  search?: string;
}) {
  return (
    <View style={styles.top}>
      <View style={styles.topLogo}>
        <Logo />
      </View>
      <ChildPills list={list} compact={!search} />
      <View style={styles.flex} />
      {search ? <ParentSearch placeholder={search} /> : null}
      <Bell count={me.notifications} />
      <MeChip name={me.name} role={me.mode} avatar={me.avatar} />
    </View>
  );
}

/** The parent top bar's search, over this parent's own menu. */
function ParentSearch({ placeholder }: { placeholder: string }) {
  const items = useOptionalPortalMenu('parent');
  const nav = useMemo(() => items.map(({ label, icon, href }): NavItem => ({ label, icon, href })), [items]);
  return <SearchField placeholder={placeholder} style={styles.topSearch} items={nav} />;
}

/** The school parent's sidebar (lib/navigation's one registry), as the approved design draws it. */
export const PARENT_NAV: readonly NavItem[] = navFor('parent').map(({ label, icon, href }) => ({ label, icon, href }));

/** A parent desktop page: top bar, the "Parent" sidebar and the page beside it. */
export function ParentDesk({
  list,
  me,
  search,
  active,
  children,
}: {
  list: readonly PortalChild[];
  me: { name: string; mode: string; avatar: Picture; notifications: number };
  search: string;
  active: string;
  children: ReactNode;
}) {
  return (
    <DeskHost>
      <ParentTopBar list={list} me={me} search={search} />
      <View style={styles.body}>
        <ParentSideNav active={active} />
        <View style={styles.main}>{children}</View>
      </View>
    </DeskHost>
  );
}

/**
 * The parent sidebar in the approved design's look, listing this parent's own menu (the school parent's 9 items, or
 * the independent parent's) and lighting the page's item.
 */
export function ParentSideNav({ active }: { active: string }) {
  const items = useOptionalPortalMenu('parent');
  const path = usePathname();
  const { tab } = useGlobalSearchParams<{ tab?: string }>();
  const nav = useMemo(() => items.map(({ label, icon, href }): NavItem => ({ label, icon, href })), [items]);
  return <SideNav heading="Parent" items={nav} active={parentActiveLabel(items, active, path, typeof tab === 'string' ? tab : undefined)} />;
}

/** The school-admin desktop top bar: logo, a wide search, optional help, alerts and the admin. */
export function SchoolTopBar({
  search,
  me,
  help = false,
  nav,
  place,
}: {
  search: string;
  me: { name: string; role: string; avatar?: Picture; initial: string; notifications: number };
  help?: boolean;
  nav?: readonly NavItem[];
  /** The school and campus the page is about, shown beside the bell on pages whose design names it. */
  place?: string;
}) {
  return (
    <View style={[styles.top, styles.topLayer]}>
      <View style={styles.topLogo}>
        <Logo />
      </View>
      <SearchField placeholder={search} style={styles.schoolSearch} items={nav} />
      <View style={styles.flex} />
      {place ? (
        <View style={styles.place}>
          <Icon name="pin" size={18} color={NAVY} />
          <Text style={styles.placeText} numberOfLines={1}>
            {place}
          </Text>
        </View>
      ) : null}
      {help && isServed('/help') ? (
        <Pressable onPress={() => router.push('/help')} accessibilityRole="link" accessibilityLabel="Help" hitSlop={8}>
          <Icon name="help" size={28} color={NAVY} />
        </Pressable>
      ) : null}
      <Bell count={me.notifications} />
      <View style={styles.topDivider} />
      <MeChip name={me.name} role={me.role} avatar={me.avatar} initial={me.initial} />
    </View>
  );
}

/** A school-admin desktop page: top bar, unified light institutional sidebar, and the page beside it. */
export function SchoolDesk({
  search,
  me,
  help,
  nav,
  active,
  sub,
  place,
  children,
}: {
  search: string;
  me: { name: string; role: string; avatar?: Picture; initial: string; notifications: number };
  help?: boolean;
  nav: readonly NavItem[];
  active: string;
  sub?: string;
  place?: string;
  children: ReactNode;
}) {
  return (
    <DeskHost>
      <SchoolTopBar search={search} me={me} help={help} nav={nav} place={place} />
      <View style={styles.body}>
        <UnifiedSchoolSidebar fallbackActive={active} fallbackSub={sub} />
        <View style={styles.main}>{children}</View>
      </View>
    </DeskHost>
  );
}

/** The parent phone pages' child switcher: a sideways row of child cards. */
export function ChildCards({ list }: { list: readonly PortalChild[] }) {
  const [current, setCurrent] = useCurrentChild();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cards} accessibilityRole="radiogroup" accessibilityLabel="Your children">
      {list.map((c) => {
        const on = c.id === current;
        return (
          <Pressable
            key={c.id}
            style={[styles.card, on && styles.cardOn]}
            onPress={() => setCurrent(c.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}>
            <FacePhoto source={c.avatar} name={c.name} size={40} />
            <View>
              <Text style={styles.cardName}>{c.name}</Text>
              <Text style={styles.cardLevel}>{c.level}</Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export interface PortalTab {
  label: string;
  icon: IconName;
  href: string;
  badge?: number;
}

/** A parent's phone bar: their menu's four named tabs, then More (the school parent's is the approved design's bar). */
export function parentPhoneTabs(kind: ParentKind | undefined): readonly PortalTab[] {
  return [
    ...tabBar(parentMenu(kind)).tabs.map(({ label, icon, href }): PortalTab => ({ label, icon, href })),
    { label: 'More', icon: 'more', href: '/more' },
  ];
}

const PARENT_TABS = { school: parentPhoneTabs('school'), independent: parentPhoneTabs('independent') } as const;

const ONBOARDING_TABS: readonly PortalTab[] = [
  { label: 'Home', icon: 'home', href: '/' },
  { label: 'Timetable', icon: 'book', href: '/admin/timetable' },
  { label: 'Students', icon: 'person', href: '/admin/rosters' },
  { label: 'Onboarding', icon: 'cap', href: '/admin/onboarding' },
  { label: 'More', icon: 'more', href: '/more' },
];

const ADMIN_TABS: readonly PortalTab[] = [
  { label: 'Dashboard', icon: 'home', href: '/' },
  { label: 'Students', icon: 'book', href: '/admin/rosters' },
  { label: 'Academics', icon: 'cap', href: '/admin/academics' },
  { label: 'Reports', icon: 'clipboard', href: '/admin/report-cards' },
  { label: 'More', icon: 'more', href: '/more' },
];

// Which pages draw which frame lives in lib/portal-frame, shared with the shell.
export { isSchoolRefPath, PARENT_REF_PATHS } from '@/lib/portal-frame';

/** The school-admin phone tab bar: Home, Students, this page's section, then Reports or Messages, and More. */
function schoolTabs(path: string): readonly PortalTab[] {
  const home: PortalTab = { label: 'Home', icon: 'home', href: '/' };
  const students: PortalTab = { label: 'Students', icon: 'people', href: '/admin/rosters' };
  const reports: PortalTab = { label: 'Reports', icon: 'clipboard', href: '/admin/report-cards' };
  const messages: PortalTab = { label: 'Messages', icon: 'chat', href: '/messages' };
  const more: PortalTab = { label: 'More', icon: 'more', href: '/more' };
  const finance: PortalTab = { label: 'Finance', icon: 'columns', href: '/admin/finance/fees' };
  if (path === '/admin/rosters') return [home, students, { label: 'Timetable', icon: 'book', href: '/admin/timetable' }, reports, more];
  if (path === '/admin/timetable') return [home, students, { label: 'Timetable', icon: 'columns', href: path }, reports, more];
  if (path === '/admin/report-cards') return [home, students, { label: 'Reports', icon: 'clipboard', href: path }, messages, more];
  if (path === '/admin/library') return [home, students, { label: 'Library', icon: 'columns', href: path }, messages, more];
  if (path === '/admin/attendance' || path === '/admin/scan') return [home, students, { label: 'Attendance', icon: 'qr', href: '/admin/attendance' }, { label: 'Scan', icon: 'scan', href: '/admin/scan' }, more];
  if (path.startsWith('/admin/finance') || path === '/admin/accounting') {
    return [
      home,
      { label: 'Fees', icon: 'wallet', href: '/admin/finance/fees' },
      { label: 'Ledger', icon: 'doc', href: '/admin/finance/ledger' },
      { label: 'Books', icon: 'chart', href: '/admin/finance/accounting' },
      more,
    ];
  }
  if (path === '/admin/settings') return [home, students, finance, messages, more];
  if (path === '/admin/onboarding') return ONBOARDING_TABS;
  return ADMIN_TABS;
}

/** The reference tab bar for this mode and page in a design build, or null for the shared one. */
export function portalTabsFor(portal: string, path: string, parentKind?: ParentKind): readonly PortalTab[] | null {
  // Every page in the school portal keeps the school tab bar, not just the /admin ones.
  if (isSchoolRefPath(path) || portal === 'school') return schoolTabs(path);
  if (portal === 'parent') return PARENT_TABS[parentKind ?? 'school'];
  return null;
}

/** The designed tabs the account may open; other pages of its menu take the places of the rest. */
export function offeredTabs(tabs: readonly PortalTab[], may: ((path: string) => boolean) | null): readonly PortalTab[] {
  return may ? tabs.filter((t) => may(t.href)) : tabs;
}

/** The tabs a designed phone bar draws on this phone; its More page lists the rest of the menu. */
export function useFittedTabs(tabs: readonly PortalTab[], menu: Portal): readonly PortalTab[] {
  const { width } = useWindowDimensions();
  const pages = useOptionalPortalMenu(menu);
  const may = useSafeCanOpen();
  return useMemo(
    () => fitPhoneTabs(offeredTabs(tabs, may), phoneTabSlots(width), pages.map((i): PortalTab => ({ label: i.short ?? i.label, icon: i.icon, href: i.href }))),
    [tabs, width, pages, may],
  );
}

/**
 * The white phone tab bar of the parent, school-admin and Command references, fitted to the phone: the designed tabs
 * where they fit, fewer on a small phone and more of the menu's pages on a wide one (phoneTabSlots).
 */
export function PortalTabBar({ tabs, menu, navy = false }: { tabs: readonly PortalTab[]; menu: Portal; navy?: boolean }) {
  const path = usePathname();
  const { tab } = useGlobalSearchParams<{ tab?: string }>();
  const fitted = useFittedTabs(tabs, menu);
  const lit = litTab(fitted, useOptionalPortalMenu(menu), path, tab);
  return (
    <FloatingTabBar canvas={CANVAS} navy={navy}>
      {fitted.map((t) => {
        const on = t.href === lit;
        const color = navy ? WHITE : on ? BLUE : BODY;
        return (
          <Pressable key={t.href} style={styles.tabItem} onPress={() => openMenuPage(t.href as never)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.badge ? `${t.badge} ${t.label} unread` : t.label}>
            <View>
              <Icon name={t.icon} size={navy ? 20 : 26} color={color} />
              {t.badge ? (
                // The tab's name already says how many are unread (badge first, as drawn), so the number isn't read twice.
                <View aria-hidden importantForAccessibility="no-hide-descendants" style={styles.tabBadgeAt}>
                  <CountBadge count={t.badge} size={19} style={styles.tabBadge} />
                </View>
              ) : null}
            </View>
            <Text style={[styles.tabLabel, { color }, on && styles.tabLabelOn]} maxFontSizeMultiplier={BAR_TEXT_MAX} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
              {t.label}
            </Text>
          </Pressable>
        );
      })}
    </FloatingTabBar>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  canvas: { flex: 1, backgroundColor: CANVAS },
  canvasContent: { minHeight: '100%' },
  logo: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  leaf: { width: 40, height: 42 },
  leafPhone: { width: 40, height: 42 },
  brand: { fontSize: 27, lineHeight: 30, fontWeight: '800', color: NAVY, letterSpacing: -0.6 },
  brandPhone: { fontSize: 25, lineHeight: 28 },
  brandSub: { fontSize: 13.5, fontWeight: '600', color: NAVY },
  brandSubPhone: { fontSize: 13 },
  bellBadge: { position: 'absolute', top: -7, right: -9, borderWidth: 1.5, borderColor: WHITE },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    height: PORTAL_TOP_HEIGHT,
    paddingHorizontal: 28,
    backgroundColor: Overlay.whiteA92,
    borderBottomWidth: 1,
    borderColor: LINE,
  },
  topLogo: { width: 200 },
  topLayer: { zIndex: 40 },
  searchWrap: { position: 'relative', zIndex: 50 },
  jumpMenu: { position: 'absolute', top: 52, left: 0, right: 0, borderRadius: 12, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE, paddingVertical: 6, zIndex: 60 },
  jumpRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 9 },
  jumpLabel: { fontSize: 13.5, fontWeight: '600', color: NAVY },
  jumpEmpty: { paddingHorizontal: 14, paddingVertical: 10, fontSize: 12.5, color: MUTED },
  // A long name or a fourth child takes room from the search before the children.
  topSearch: { width: 340, minWidth: 200, flexShrink: 20 },
  schoolSearch: { width: 600, marginLeft: 24 },
  topDivider: { width: 1, height: 40, backgroundColor: LINE },
  place: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, maxWidth: 360, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  placeText: { fontSize: 14, fontWeight: '600', color: NAVY, flexShrink: 1 },
  body: { flexDirection: 'row', flex: 1 },
  side: { width: 214, paddingTop: 24, paddingHorizontal: 14, gap: 4, borderRightWidth: 1, borderColor: LINE, backgroundColor: Overlay.whiteA55 },
  sideMenu: { gap: 4 },
  sideHeading: { marginBottom: 6, marginLeft: 14, fontSize: 17, fontWeight: '800', color: NAVY },
  sideItem: { flexDirection: 'row', alignItems: 'center', gap: 14, height: 48, paddingHorizontal: 14, borderRadius: 12 },
  sideItemOn: { backgroundColor: SELECT },
  sideItemHover: { backgroundColor: Maple.blueSoft },
  sideText: { fontSize: 16, color: BODY },
  sideTextOn: { color: BLUE, fontWeight: '600' },
  main: { flex: 1, minWidth: 0, paddingHorizontal: 26, paddingTop: 22, paddingBottom: 36 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 48, paddingHorizontal: 18, borderRadius: 24, backgroundColor: Maple.blueSoft },
  searchInput: { flex: 1, minWidth: 0, height: 48, paddingVertical: 0, fontSize: 15, color: NAVY },
  me: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  meAvatar: { width: 52, height: 52, borderRadius: 26 },
  meName: { fontSize: 16, fontWeight: '700', color: NAVY },
  meRole: { fontSize: 14, color: BODY },
  pills: { flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1, minWidth: 0 },
  pillScroll: { flexGrow: 0, flexShrink: 1 },
  pillRow: { alignItems: 'center', gap: 12 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 11, width: 160, height: 58, paddingHorizontal: 10, borderRadius: 13, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE },
  pillCompact: { width: 170 },
  pillOn: { backgroundColor: SELECT, borderColor: Maple.blueLine, borderWidth: 1.5 },
  pillName: { fontSize: 14.5, fontWeight: '700', color: NAVY },
  pillLevel: { fontSize: 13, color: BODY },
  addChild: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 52, paddingHorizontal: 16, borderRadius: 14, backgroundColor: Maple.blueSelected },
  addChildText: { fontSize: 15, fontWeight: '600', color: BLUE },
  // A 14px gap lets logo, bell and photo fit a 320px phone (20px pushed the photo 7px off screen).
  cards: { gap: 8, paddingHorizontal: 20, paddingVertical: 4, alignItems: 'center' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 110, height: 60, paddingHorizontal: 7, paddingRight: 10, borderRadius: 12, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE },
  cardOn: { backgroundColor: SELECT, borderColor: Maple.blueLine, borderWidth: 1.5 },
  cardName: { fontSize: 14, fontWeight: '700', color: NAVY },
  cardLevel: { fontSize: 12.5, color: BODY },
  cardMore: { width: 22, height: 60, alignItems: 'center', justifyContent: 'center' },
  tabItem: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 50, paddingHorizontal: 2 },
  tabLabel: { fontSize: 12 },
  tabLabelOn: { fontWeight: '600' },
  tabBadgeAt: { position: 'absolute', top: -6, right: -12 },
  tabBadge: { borderWidth: 1.5, borderColor: WHITE },
});
