import { Image } from '@/components/picture';
import { type Href, router, useGlobalSearchParams, usePathname } from 'expo-router';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Icon } from '@/components/icon';
import { ShellContext, useShell } from '@/components/ui';
import { PageEdges } from '@/components/ui/PageEdges';
import { WindowArea } from '@/components/ui/WindowArea';
import { Breakpoints } from '@/constants/theme';
import { useOptionalAccess } from '@/lib/access/access-context';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { isLiveSection } from '@/lib/careers/sections';
import { useUnreadCount } from '@/lib/inbox/queries';
import { PAGE_GUTTER, PAGE_MAX_WIDTH, pageWidth } from '@/lib/layout';
import { useUnreadMessages } from '@/lib/messages/unread';
import { mockData } from '@/lib/mock';
import { activeKey, type NavItem, type NavMode, navMode, type Portal, PORTAL_LABELS, topBarSplit } from '@/lib/navigation';
import { usePortal } from '@/lib/portal-context';
import { useInstalled } from '@/lib/use-installed';
import { useSwitcher } from '@/lib/switcher-context';
import { openMenuPage } from '@/lib/menu-nav';
import { Maple, Radii, TypeScale } from '@/constants/maple';
import { MapleLogo } from '@/components/brand/MapleLogo';
import { Overlay } from '@/constants/palette';
import { HIDDEN } from '@/lib/hidden';
import { personPhoto } from '@/lib/person-photo';
import { workspaceName } from '@/lib/teacher-workspace';

import { useChosenWorkspace, usePortalMenu, useSavedMoreGroup, useTeacherWorkspaces } from './use-teacher-menu';

/** Sidebar width on wide screens; below the extra-wide breakpoint it folds to an icon rail. */
export const LEARNER_SIDE = 208;
export const LEARNER_RAIL = 76;
const HEADER = 64;
const C = {
  navy: Maple.navyDeep,
  ink: Maple.navy,
  body: Maple.body,
  blue: Maple.blue,
  soft: Maple.blueSoft,
  line: Maple.blueSelected,
  canvas: Maple.blueSoft,
  white: Maple.surface,
  purple: Maple.blue,
} as const;

/** The sidebar's width at this window width. */
export const learnerSideWidth = (width: number) => (width >= Breakpoints.extraWide ? LEARNER_SIDE : LEARNER_RAIL);

/** Sidebar, top bar or bottom tabs for this device (see navMode in lib/navigation). */
export function useNavMode(): NavMode {
  const { width } = useWindowDimensions();
  const installed = useInstalled();
  return navMode({ os: Platform.OS, width, installed });
}

const TOP_TAB = 82;
const TOP_TAB_W = 76;
const TOP_BRAND = 192;
/** Search, notifications, divider, and the profile chip. */
const TOP_RIGHT = 256;

/** The shared top header (learner and teacher portals): brand, tabs/search, notifications and account menu. */
export function LearnerHeader({ mode = 'sidebar', portal = 'learner' }: { mode?: NavMode; portal?: Portal }) {
  const me = useMe();
  const switcher = useSwitcher();
  const unread = useUnreadCount().data ?? 0;
  const { width } = useWindowDimensions();
  const isTeacher = portal === 'teacher';
  const name = me.data?.full_name ?? (isTeacher ? 'Teacher' : 'Learner');
  const roleLabel = PORTAL_LABELS[portal];
  const sample = isTeacher ? mockData()?.teacher.teacherHome.me.avatar : mockData()?.learner.learnerHome.avatar;
  const avatar = sample ?? personPhoto(me.data?.photo_url, API_URL);
  const searchHref: Href = isTeacher ? '/teach/library' : '/learn/explore';
  const searchPlaceholder = isTeacher ? 'Search classes, students, or resources...' : 'Search subjects, lessons, past papers...';
  const top = mode === 'topbar';
  return (
    <View style={s.header}>
      {/* In the top bar the header lines up with the page: the same centred width and gutter. */}
      <View style={top ? s.headerRowTop : s.headerRow}>
        <Pressable
          style={[s.brand, top ? s.brandTop : { width: learnerSideWidth(width) }]}
          onPress={() => openMenuPage('/')}
          accessibilityRole="link">
          {/* The name shows when there's room for it: the top bar, or a very wide window. */}
          <MapleLogo markStyle={s.leaf} markOnly={!(mode === 'topbar' || width >= Breakpoints.extraWide)} />
        </Pressable>
        {mode === 'topbar' ? (
          <TopTabs portal={portal} />
        ) : (
          <>
            <Pressable
              style={s.search}
              onPress={() => openMenuPage(searchHref)}
              accessibilityRole="search"
              accessibilityLabel={searchPlaceholder}>
              <Icon name="search" size={18} color={C.body} />
              <Text style={s.searchText} numberOfLines={1}>
                {searchPlaceholder}
              </Text>
            </Pressable>
            <View style={s.flex} />
          </>
        )}
        <View style={s.rightGroup}>
          {mode === 'topbar' ? (
            <Pressable
              style={({ hovered }: { hovered?: boolean }) => [s.iconBtn, hovered && s.hover]}
              onPress={() => openMenuPage(searchHref)}
              accessibilityRole="search"
              accessibilityLabel={searchPlaceholder}
              hitSlop={4}>
              <Icon name="search" size={19} color={C.ink} />
            </Pressable>
          ) : null}
          <Pressable
            style={({ hovered }: { hovered?: boolean }) => [s.iconBtn, hovered && s.hover]}
            onPress={() => openMenuPage('/inbox')}
            accessibilityRole="button"
            accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
            hitSlop={4}>
            <Icon name="bell" size={19} color={C.ink} />
            {unread > 0 ? <View style={s.bellDot} /> : null}
          </Pressable>
          <View style={s.rightDivider} />
          <Pressable
            style={({ hovered }: { hovered?: boolean }) => [s.me, hovered && s.meHover]}
            onPress={switcher?.open}
            disabled={!switcher}
            accessibilityRole="button"
            accessibilityHint={switcher ? 'Opens the mode switcher' : undefined}
            testID="signed-in-person">
            {avatar ? (
              <Image decorative source={avatar} style={s.avatar} contentFit="cover" />
            ) : (
              <View style={[s.avatar, s.avatarBlank]} {...HIDDEN}>
                <Text aria-hidden style={s.avatarText}>{name.slice(0, 1).toUpperCase()}</Text>
              </View>
            )}
            <View style={s.meInfo}>
              <Text style={s.name} numberOfLines={1}>
                {name}
              </Text>
              {isTeacher ? (
                <TeacherWorkspaceLabel fallback={roleLabel} />
              ) : (
                <Text style={s.roleSub} numberOfLines={1}>
                  {roleLabel}
                </Text>
              )}
            </View>
            <Icon name="chevronDown" size={14} color={C.body} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function Item({
  item,
  active,
  rail,
  onPress,
  sub = false,
}: {
  item: NavItem;
  active: boolean;
  rail: boolean;
  onPress: () => void;
  sub?: boolean;
}) {
  return (
    <Pressable
      style={({ hovered }) => [
        sub ? s.sub : s.item,
        rail && s.itemRail,
        active && (sub ? s.subOn : s.itemOn),
        hovered && !active && s.hover,
      ]}
      onPress={onPress}
      accessibilityRole="link"
      accessibilityState={{ selected: active }}
      aria-current={active ? 'page' : undefined}
      accessibilityLabel={item.label}>
      <Icon name={item.icon} size={sub ? 16 : 21} color={active ? (sub ? C.blue : C.white) : C.ink} />
      {!rail ? (
        <Text style={[sub ? s.subText : s.itemText, active && (sub ? s.subTextOn : s.itemTextOn)]} numberOfLines={1}>
          {item.label}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** The current child of an open section, such as Career Compass's tab. */
function useActiveChild(item: NavItem): string | undefined {
  const path = usePathname();
  const { tab } = useGlobalSearchParams<{ tab?: string }>();
  if (item.key !== 'careers') return undefined;
  if (path.startsWith('/universities')) return 'careers-programs';
  return `careers-${isLiveSection(tab) ? tab : 'home'}`;
}

function Children({ item, rail, onNavigate }: { item: NavItem; rail: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  const current = useActiveChild(item);
  const here = path === item.href;
  return (
    <View style={s.children}>
      {(item.children ?? []).map((c) => (
        <Item
          key={c.key}
          item={c}
          sub
          rail={rail}
          active={c.key === current}
          onPress={() => {
            const q = c.href.split('?tab=')[1];
            onNavigate?.();
            // Inside the section, switch its tab in place; from elsewhere, open it.
            if (here) router.setParams({ tab: q });
            else openMenuPage(c.href as Href);
          }}
        />
      ))}
    </View>
  );
}

function GoPremium({ onNavigate }: { onNavigate?: () => void }) {
  const access = useOptionalAccess()?.access;
  if (!access || (access.phase === 'paid' && access.tier === 'premium')) return null;
  return (
    <View style={s.premium}>
      <View style={s.premiumHead}>
        <Icon name="crown" size={20} color={C.purple} />
        <Text style={s.premiumTitle}>Go Premium</Text>
      </View>
      <Text style={s.premiumText}>Get detailed career insights, assessments and more.</Text>
      <Pressable
        style={s.premiumBtn}
        onPress={() => {
          onNavigate?.();
          router.push('/plans?need=premium' as Href);
        }}
        accessibilityRole="button">
        <Text style={s.premiumBtnText}>Upgrade Now</Text>
        <Icon name="arrowRight" size={14} color={C.white} />
      </Pressable>
    </View>
  );
}

/** Under a teacher's name, the workspace they're working in: the school's name, or Independent Tutor (proposal, section 15). */
function TeacherWorkspaceLabel({ fallback }: { fallback: string }) {
  const workspace = workspaceName(useTeacherWorkspaces(true), useChosenWorkspace());
  return (
    <Text style={s.roleSub} numberOfLines={1}>
      {workspace ?? fallback}
    </Text>
  );
}

const MORE_GROUP = 'More';

/** The menu's named groups other than More, in the menu's order, each with its pages. */
function namedGroups(items: readonly NavItem[]): [string, NavItem[]][] {
  const out = new Map<string, NavItem[]>();
  for (const i of items) {
    if (!i.group || i.group === MORE_GROUP) continue;
    out.set(i.group, [...(out.get(i.group) ?? []), i]);
  }
  return [...out.entries()];
}

/** A portal's menu: the main pages, the open section's children, its named groups, More, and (for learners) Go Premium. */
export function PortalNav({ portal, rail, onNavigate }: { portal: Portal; rail: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  // Only what this account's role may open (the API would refuse the rest).
  const items = usePortalMenu(portal);
  const active = activeKey(items, path);
  const main = items.filter((i) => !i.group);
  const more = items.filter((i) => i.group === MORE_GROUP);
  // Named groups other than More (the learner's Examinations & Schools) sit open under their heading, ahead of More.
  const sections = namedGroups(items);
  const moreActive = more.some((i) => i.key === active);
  // A school teacher's More stays as they last left it at that school, and a learner's in their learning context;
  // others start with it shut.
  const savedMore = useSavedMoreGroup(portal);
  const [moreState, setMoreState] = useState<{ forActive: string | undefined; open: boolean } | null>(null);
  const remembered = moreState?.open ?? savedMore.open ?? false;
  const moreOpen = moreState !== null && moreState.forActive === active ? moreState.open : moreActive || remembered;
  const toggleMore = () => {
    setMoreState({ forActive: active, open: !moreOpen });
    savedMore.setOpen(!moreOpen);
  };
  const go = (href: string) => {
    onNavigate?.();
    openMenuPage(href as Href);
  };
  return (
    <>
      <ScrollView contentContainerStyle={s.nav} role="navigation" accessibilityLabel="Main menu">
        {main.map((i) => (
          <View key={i.key}>
            <Item item={i} active={i.key === active} rail={rail} onPress={() => go(i.href)} />
            {i.children && i.key === active ? <Children item={i} rail={rail} onNavigate={onNavigate} /> : null}
          </View>
        ))}
        {sections.map(([group, list]) => (
          <View key={group} style={s.section} accessibilityRole="list" accessibilityLabel={group}>
            {!rail ? (
              <Text style={s.sectionHead} numberOfLines={1}>
                {group}
              </Text>
            ) : null}
            {list.map((i) => (
              <Item key={i.key} item={i} rail={rail} active={i.key === active} onPress={() => go(i.href)} />
            ))}
          </View>
        ))}
        {more.length ? (
          <Pressable
            style={[s.item, rail && s.itemRail, !moreOpen && moreActive && s.itemOn]}
            onPress={toggleMore}
            accessibilityRole="button"
            accessibilityState={{ expanded: moreOpen }}
            accessibilityLabel="More pages">
            <Icon name="more" size={21} color={!moreOpen && moreActive ? C.white : C.ink} />
            {!rail ? <Text style={[s.itemText, !moreOpen && moreActive && s.itemTextOn]}>More</Text> : null}
            {!rail ? <Icon name={moreOpen ? 'chevronDown' : 'chevronRight'} size={14} color={!moreOpen && moreActive ? C.white : C.body} /> : null}
          </Pressable>
        ) : null}
        {moreOpen
          ? more.map((i) => <Item key={i.key} item={i} sub rail={rail} active={i.key === active} onPress={() => go(i.href)} />)
          : null}
      </ScrollView>
      {!rail && portal === 'learner' ? <GoPremium onNavigate={onNavigate} /> : null}
    </>
  );
}

/** The light collapsible sidebar (an installed app on a computer, or a tablet). */
export function LearnerSidebar({ portal = 'learner' }: { portal?: Portal } = {}) {
  const { width } = useWindowDimensions();
  return (
    <View style={[s.side, { width: learnerSideWidth(width) }]}>
      <PortalNav portal={portal} rail={width < Breakpoints.extraWide} />
    </View>
  );
}

/** The browser top bar's menu: the main pages that fit, and More for the rest. */
function TopTabs({ portal }: { portal: Portal }) {
  const path = usePathname();
  const { width } = useWindowDimensions();
  const unreadMessages = useUnreadMessages();
  const items = usePortalMenu(portal);
  const active = activeKey(items, path);
  const row = pageWidth(width) - PAGE_GUTTER * 2;
  const slots = Math.floor((row - TOP_BRAND - TOP_RIGHT) / TOP_TAB) - 1;
  const { tabs, more } = topBarSplit(items, slots);
  const [open, setOpen] = useState(false);
  const moreOn = more.some((i) => i.key === active);
  return (
    <View style={s.topTabs} role="navigation" accessibilityLabel="Main menu">
      {/* The tablist holds only the page tabs; More opens a menu, so it sits beside the list, not in it. */}
      <View style={s.topTabList} accessibilityRole="tablist">
        {tabs.map((i) => {
          const on = i.key === active;
          const hasDot = i.key === 'messages' && unreadMessages > 0;
          return (
            <Pressable
              key={i.key}
              style={({ hovered }) => [s.topTab, on && s.topTabOn, hovered && !on && s.hover]}
              onPress={() => openMenuPage(i.href as Href)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              // The name it's read by is the label it shows (WCAG 2.5.3), so "Videos" is "Videos" to everyone.
              accessibilityLabel={i.short ?? i.label}>
              <View style={s.tabIconWrap}>
                <Icon name={i.icon} size={18} color={on ? C.blue : C.ink} />
                {hasDot ? <View style={s.tabDot} /> : null}
              </View>
              <Text style={[s.topTabText, on && s.topTabTextOn]} numberOfLines={1}>
                {i.short ?? i.label}
              </Text>
              {on ? <View style={s.topLine} /> : null}
            </Pressable>
          );
        })}
      </View>
      {more.length > 0 ? (
        <Pressable
          style={({ hovered }) => [s.topTab, moreOn && s.topTabOn, hovered && !moreOn && s.hover]}
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel="More pages">
          <View style={s.tabIconWrap}>
            <Icon name="more" size={18} color={moreOn ? C.blue : C.ink} />
          </View>
          <Text style={[s.topTabText, moreOn && s.topTabTextOn]}>More</Text>
          {moreOn ? <View style={s.topLine} /> : null}
        </Pressable>
      ) : null}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.menuScrim} onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Close menu">
          <View style={s.menuAlign}>
            <View style={s.menu}>
              <ScrollView contentContainerStyle={s.menuList}>
                {more.map((i) => (
                  <Item
                    key={i.key}
                    item={i}
                    sub
                    rail={false}
                    active={i.key === active}
                    onPress={() => {
                      setOpen(false);
                      openMenuPage(i.href as Href);
                    }}
                  />
                ))}
              </ScrollView>
            </View>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

/** The phone menu's More: the whole menu as a drawer from the left. */
export function NavDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { portal } = usePortal();
  const path = usePathname();
  const openedOn = useRef(path);
  // A link from outside the menu, such as a tapped notification, opens its page under it.
  useEffect(() => {
    if (openedOn.current === path) return;
    openedOn.current = path;
    if (open) onClose();
  }, [path, open, onClose]);
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <WindowArea>
        <View style={s.drawerRoot}>
          <PageEdges style={s.drawer} edges={['top', 'bottom', 'left']}>
            <View style={s.drawerHead}>
              <MapleLogo markStyle={s.leaf} />
              <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close menu">
                <Icon name="close" size={22} color={C.ink} />
              </Pressable>
            </View>
            <PortalNav portal={portal} rail={false} onNavigate={onClose} />
          </PageEdges>
          <Pressable style={s.flex} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu" />
        </View>
      </WindowArea>
    </Modal>
  );
}

/**
 * The learner's header and sidebar around a page, for pages outside the app shell (the public
 * directory when signed in). The app shell draws the same two itself.
 */
export function LearnerChrome({ children }: { children: ReactNode }) {
  const shell = useShell();
  const { width } = useWindowDimensions();
  const mode = useNavMode();
  const side = mode === 'sidebar' ? learnerSideWidth(width) : 0;
  const value = useMemo(() => ({ ...shell, wide: true, contentWidth: width - side }), [shell, width, side]);
  return (
    <View style={s.root}>
      <LearnerHeader mode={mode} />
      <View style={s.row}>
        {mode === 'sidebar' ? <LearnerSidebar /> : null}
        <View style={s.flex}>
          <ShellContext.Provider value={value}>{children}</ShellContext.Provider>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  root: { flex: 1, backgroundColor: C.canvas },
  row: { flex: 1, flexDirection: 'row' },
  header: { height: HEADER, borderBottomWidth: 1, borderBottomColor: Maple.border, backgroundColor: C.white },
  headerRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 16, paddingRight: PAGE_GUTTER },
  headerRowTop: {
    flex: 1,
    width: '100%',
    maxWidth: PAGE_MAX_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: PAGE_GUTTER,
  },
  brandTop: { minWidth: TOP_BRAND, flexShrink: 0, paddingLeft: 0 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 22 },
  leaf: { width: 34, height: 34 },
  brandName: { fontSize: 21, lineHeight: 23, fontWeight: '700', color: C.navy },
  brandSub: { fontSize: 10.5, lineHeight: 12, fontWeight: '600', color: C.navy },
  search: {
    flex: 1,
    maxWidth: 560,
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  searchText: { flex: 1, fontSize: 13.5, color: C.body },
  rightGroup: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  iconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
  },
  rightDivider: { width: 1, height: 22, backgroundColor: Maple.border, marginHorizontal: 2 },
  bellDot: { position: 'absolute', right: 6, top: 6, width: 8, height: 8, borderRadius: 4, backgroundColor: Maple.error, borderWidth: 1.5, borderColor: C.white },
  me: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderRadius: 10,
  },
  meHover: { backgroundColor: Maple.blueSoft },
  meInfo: { gap: 1, maxWidth: 130 },
  avatar: { width: 34, height: 34, borderRadius: 17 },
  avatarBlank: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSelected },
  avatarText: { fontSize: 14, fontWeight: '700', color: C.blue },
  name: { fontSize: 13.5, lineHeight: 16, fontWeight: '600', color: C.navy },
  roleSub: { fontSize: 11, lineHeight: 13, fontWeight: '500', color: Maple.muted },
  side: { borderRightWidth: 1, borderRightColor: Maple.blueSelected, backgroundColor: C.white },
  nav: { gap: 3, paddingTop: 12, paddingBottom: 12 },
  item: {
    marginHorizontal: 12,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingLeft: 12,
    paddingRight: 10,
    borderRadius: 12,
  },
  itemRail: { justifyContent: 'center', paddingLeft: 0, paddingRight: 0 },
  itemOn: { backgroundColor: C.blue },
  hover: { backgroundColor: Maple.blueSoft },
  itemText: { flex: 1, fontSize: 14.5, fontWeight: '500', color: C.ink },
  itemTextOn: { fontWeight: '600', color: C.white },
  children: { gap: 2, marginTop: 4, marginBottom: 6 },
  section: { gap: 3, marginTop: 10 },
  sectionHead: { ...TypeScale.meta, marginHorizontal: 24, marginBottom: 2, fontWeight: '600', color: Maple.muted },
  sub: { marginHorizontal: 12, height: 36, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 18, borderRadius: 10 },
  subOn: { backgroundColor: C.soft },
  subText: { flex: 1, fontSize: 13, color: C.ink },
  subTextOn: { fontWeight: '600', color: C.blue },
  topTabs: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  topTabList: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  topTab: { width: TOP_TAB_W, height: 52, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 10 },
  topTabOn: { backgroundColor: C.soft },
  tabIconWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  tabDot: {
    position: 'absolute',
    right: -4,
    top: -2,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: Maple.error,
    borderWidth: 1,
    borderColor: C.white,
  },
  topTabText: { fontSize: 11.5, fontWeight: '500', color: C.ink },
  topTabTextOn: { fontWeight: '600', color: C.blue },
  topLine: { position: 'absolute', left: 12, right: 12, bottom: -6, height: 3, borderRadius: 2, backgroundColor: C.blue },
  menuScrim: { flex: 1, paddingTop: HEADER },
  menuAlign: {
    width: '100%',
    maxWidth: PAGE_MAX_WIDTH,
    alignSelf: 'center',
    alignItems: 'flex-end',
    paddingHorizontal: PAGE_GUTTER,
  },
  menu: {
    width: 260,
    maxHeight: 520,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.white,
    shadowColor: Maple.navyDeep,
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  menuList: { paddingVertical: 8 },
  drawerRoot: { flex: 1, flexDirection: 'row', backgroundColor: Overlay.tint0B1A3FA35 },
  drawer: { width: 290, backgroundColor: C.white },
  drawerHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  premium: { gap: 8, margin: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.blueSoft },
  premiumHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  premiumTitle: { fontSize: 15, fontWeight: '800', color: C.navy },
  premiumText: { fontSize: 12, lineHeight: 16, color: C.body },
  premiumBtn: {
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: Radii.control,
    backgroundColor: C.purple,
  },
  premiumBtnText: { fontSize: 13.5, fontWeight: '700', color: C.white },
});
