import { Image } from '@/components/picture';
import { router } from 'expo-router';
import { createContext, type ReactNode, useContext, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, type TextStyle, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Bell, DeskHost } from '@/features/portal/PortalFrame';
import { RefScale } from '@/features/public/home/RefScale';
import { PAGE_GUTTER, PAGE_TOP } from '@/lib/layout';
import type { PortalTab } from '@/features/portal/PortalFrame';
import { BODY, CANVAS, LINE, MUTED, NAVY, WHITE } from '@/features/portal/tokens';
import { useOptionalCanOpen } from '@/lib/access/use-role';
import type { IconName } from '@/lib/icons';
import { useSwitcher } from '@/lib/switcher-context';
import { toast } from '@/lib/toast';
import { openMenuPage } from '@/lib/menu-nav';
import { DESIGN_DATA } from '@/lib/mock';

import { commandFit, titleType } from './command-fit';
import { SIDEBAR, SIDEBAR_ACTIVE, SIDEBAR_TEXT } from './tokens';
import { Maple } from '@/constants/maple';
import { MapleLogo } from '@/components/brand/MapleLogo';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { Overlay } from '@/constants/palette';
import { UnifiedCommandSidebar } from '@/features/command/navigation/CommandSidebar';
import { searchCommandNav, toCommandNavGroups } from '@/features/command/navigation/command-navigation';


export interface CmdMe {
  name: string;
  role: string;
  /** Their picture; real builds have none for now, so the chip shows their initials in its place. */
  avatar?: number;
  notifications: number;
}

export interface NavChild {
  label: string;
  href?: string;
  count?: number;
}

export interface NavGroup {
  label: string;
  icon: IconName;
  href?: string;
  children?: readonly NavChild[];
}

/** A count from the design's sample: shown in design builds, never in a real build, which has no such figure yet. */
const sample = (n: number, design: boolean) => (design ? n : undefined);

/** The unified Maple Command sidebar built from the single authoritative navigation registry. */
export function cmdNav(design: boolean): readonly NavGroup[] {
  return toCommandNavGroups(design);
}

export const CMD_NAV: readonly NavGroup[] = cmdNav(DESIGN_DATA);

const go = (href: string | undefined, label: string) => (href ? openMenuPage(href as never) : toast(`${label} opens here in the next release.`));

/** One sidebar entry; a group opens its children while one of them is the current page. */
function SideGroup({ g, active, sub }: { g: NavGroup; active: string; sub?: string }) {
  const on = g.label === active;
  const open = on && !!g.children;
  return (
    <View>
      <Pressable
        style={({ hovered }) => [styles.item, on && styles.itemOn, hovered && !on && styles.itemHover]}
        onPress={() => go(g.href ?? g.children?.[0]?.href, g.label)}
        accessibilityRole="menuitem"
        accessibilityState={{ selected: on, expanded: g.children ? open : undefined }}
        aria-current={on && !open ? 'page' : undefined}
        accessibilityLabel={g.label}>
        <Icon name={g.icon} size={19} color={WHITE} />
        <Text style={[styles.itemText, on && styles.itemTextOn]} numberOfLines={1}>
          {g.label}
        </Text>
        {g.children ? <Icon name={open ? 'chevronDown' : 'chevronRight'} size={14} color={SIDEBAR_TEXT} /> : null}
      </Pressable>
      {open
        ? g.children?.map((c) => {
            const here = c.label === sub;
            return (
              <Pressable
                key={c.label}
                style={({ hovered }) => [styles.child, here && styles.childOn, hovered && !here && styles.itemHover]}
                onPress={() => go(c.href, c.label)}
                accessibilityRole="menuitem"
                accessibilityState={{ selected: here }}
                aria-current={here ? 'page' : undefined}>
                <Text style={styles.bullet}>•</Text>
                <Text style={[styles.childText, here && styles.itemTextOn]} numberOfLines={1}>
                  {c.label}
                </Text>
                {c.count ? (
                  <View style={[styles.count, here && styles.countOn]}>
                    <Text style={[styles.countText, here && styles.countTextOn]}>{c.count}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })
        : null}
    </View>
  );
}

/** Keep only sidebar groups and children that this signed-in account's role is allowed to open. */
function filterNavForRole(nav: readonly NavGroup[], may: (path: string) => boolean): NavGroup[] {
  const out: NavGroup[] = [];
  for (const g of nav) {
    if (g.children?.length) {
      const children = g.children.filter((c) => !c.href || may(c.href));
      if (children.length > 0) {
        const href = g.href && may(g.href) ? g.href : undefined;
        out.push({ ...g, href, children });
      }
    } else if (!g.href || may(g.href)) {
      out.push(g);
    }
  }
  return out;
}

/** The dark command sidebar: logo, sections, health and settings, and the platform status card. */
function CommandSide({ active, sub, nav, home, platform, footer }: { active: string; sub?: string; nav: readonly NavGroup[]; home: string; platform: boolean; footer?: ReactNode }) {
  const may = useOptionalCanOpen();
  const visible = useMemo(() => (may ? filterNavForRole(nav, may) : nav), [nav, may]);
  return (
    <View style={styles.side} role="navigation">
      <Pressable style={styles.logo} onPress={() => router.push(home as never)} accessibilityRole="link">
        <MapleLogo markStyle={styles.leaf} onDark />
      </Pressable>
      <View style={styles.items} role="menu">
        {visible.map((g) => (
          <SideGroup key={g.label} g={g} active={active} sub={sub} />
        ))}
      </View>
      {platform ? (
        <>
          <View style={styles.sideRule} />
          <Pressable style={({ hovered }) => [styles.item, hovered && styles.itemHover]} onPress={() => router.push('/command/ops' as never)} accessibilityRole="link" accessibilityLabel="System Health: healthy">
            <Icon name="pulse" size={19} color={WHITE} />
            <Text style={styles.itemText}>System Health</Text>
            <View style={styles.healthDot} />
          </Pressable>
        </>
      ) : null}
      {footer ?? (
        <View style={styles.status} accessible accessibilityLabel="Platform status: all systems operational">
          <View style={styles.statusIcon}>
            <Icon name="check" size={15} color={WHITE} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.statusTitle}>Platform Status</Text>
            <Text style={styles.statusBody}>All systems operational</Text>
          </View>
        </View>
      )}
    </View>
  );
}

/** The green "Live" pill: data on the page is streaming in. */
export function LivePill({ small = false }: { small?: boolean }) {
  return (
    <View style={[styles.live, small && styles.liveSmall]} accessible accessibilityLabel="Live data">
      <View style={styles.liveDot} />
      <Text style={[styles.liveText, small && styles.liveTextSmall]}>Live</Text>
    </View>
  );
}

/** The admin at the top right; opens the mode switcher. */
/** "Mary Nakato" as "MN". */
export function initialsOf(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || '?'
  );
}

function CmdMeChip({ me }: { me: CmdMe }) {
  const switcher = useSwitcher();
  return (
    <Pressable style={styles.me} onPress={switcher?.open} accessibilityRole="button" accessibilityHint="Opens the mode switcher" testID="signed-in-person">
      {me.avatar !== undefined ? (
        <Image decorative source={me.avatar} style={styles.meAvatar} contentFit="cover" />
      ) : (
        <View style={[styles.meAvatar, styles.meInitials]}>
          <Text style={styles.meInitialsText}>{initialsOf(me.name)}</Text>
        </View>
      )}
      <View>
        <Text style={styles.meName}>{me.name}</Text>
        <Text style={styles.meRole}>{me.role}</Text>
      </View>
      <Icon name="chevronDown" size={16} color={NAVY} />
    </Pressable>
  );
}

function flattenNav(nav: readonly NavGroup[]): { label: string; group?: string; href: string }[] {
  const out: { label: string; group?: string; href: string }[] = [];
  const seen = new Set<string>();
  for (const g of nav) {
    if (g.href && !seen.has(g.href)) {
      seen.add(g.href);
      out.push({ label: g.label, href: g.href });
    }
    for (const c of g.children ?? []) {
      const key = `${c.label}:${c.href}`;
      if (c.href && !seen.has(key)) {
        seen.add(key);
        out.push({ label: c.label, group: g.label, href: c.href });
      }
    }
  }
  return out;
}

function CommandTopBar({ search, me, nav, unified }: { search: string; me: CmdMe; nav?: readonly NavGroup[]; unified: boolean }) {
  const may = useOptionalCanOpen();
  const [query, setQuery] = useState('');
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    if (unified || !nav) {
      return searchCommandNav(q, { may: may ?? undefined }).map(({ item, groupLabel }) => ({
        label: item.label,
        group: groupLabel,
        href: item.href,
      }));
    }
    const allowed = may ? filterNavForRole(nav, may) : nav;
    return flattenNav(allowed)
      .filter((item) => `${item.label} ${item.group ?? ''} ${item.href}`.toLowerCase().includes(q))
      .slice(0, 8);
  }, [nav, may, query, unified]);
  const jump = (href: string) => {
    setQuery('');
    router.push(href as never);
  };
  return (
    <View style={[styles.top, styles.topLayer]}>
      <View style={styles.searchWrap}>
        <View style={styles.search}>
          <Icon name="search" size={18} color={BODY} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => {
              if (matches[0]) jump(matches[0].href);
            }}
            placeholder={search}
            placeholderTextColor={MUTED}
            accessibilityLabel="Search Maple Command"
          />
          <Text style={styles.kbd}>⌘ K</Text>
        </View>
        {query.trim() ? (
          <View style={styles.jumpMenu}>
            {matches.length === 0 ? (
              <Text style={styles.jumpEmpty}>No matching Command pages</Text>
            ) : (
              matches.map((item) => (
                <Pressable key={`${item.label}-${item.href}`} style={styles.jumpRow} onPress={() => jump(item.href)} accessibilityRole="link">
                  <Text style={styles.jumpLabel}>{item.label}</Text>
                  {item.group ? <Text style={styles.jumpGroup}>{item.group}</Text> : null}
                </Pressable>
              ))
            )}
          </View>
        ) : null}
      </View>
      <View style={styles.flex} />
      <LivePill />
      <Bell count={me.notifications} size={25} />
      <CmdMeChip me={me} />
    </View>
  );
}

/**
 * The page beside the sidebar: it starts where the Accounting page does (26 in, 22 below the top bar) and is drawn at
 * the scale its room allows (see `commandFit`). Until its room is measured it is drawn unscaled in the room it has,
 * so the server's page already holds the content.
 */
export function CommandPage({ children }: { children: ReactNode }) {
  const [room, setRoom] = useState(0);
  const fit = commandFit(room);
  const page = <View style={styles.page}>{children}</View>;
  return (
    <View style={styles.main} onLayout={(e) => setRoom(Math.max(0, e.nativeEvent.layout.width - 2 * PAGE_GUTTER))}>
      <PageScale.Provider value={fit.scale}>
        {room > 0 ? (
          <RefScale width={room} refWidth={fit.layout}>
            {page}
          </RefScale>
        ) : (
          page
        )}
      </PageScale.Provider>
    </View>
  );
}

/** The scale the page around a component is drawn at. */
const PageScale = createContext(1);

/**
 * The written sizes of a page's title and its line, so they are Accounting's 32 and 15.5 on screen whatever scale the
 * page is drawn at.
 */
export function useTitleType(): { title: TextStyle; line: TextStyle } {
  const t = titleType(useContext(PageScale));
  return { title: { fontSize: t.fontSize, letterSpacing: t.letterSpacing }, line: { fontSize: t.lineSize } };
}

/**
 * A dark-sidebar desktop page: the sidebar, the top bar and the page. Maple Command uses its own
 * menu; school accounting pages pass theirs with `nav` and `home`.
 */
export function CommandDesk({
  me,
  search,
  active,
  sub,
  children,
  nav,
  home = '/',
  top,
  footer,
  folded = false,
}: {
  me: CmdMe;
  search: string;
  active: string;
  sub?: string;
  children: ReactNode;
  /** Pass a custom nav only for non-Command workspaces (e.g. School Admin BooksFrame). Omit for Maple Command & Finance. */
  nav?: readonly NavGroup[];
  home?: string;
  /** Replaces the command top bar (the Platform Finance workspace has its own). */
  top?: ReactNode;
  /** Replaces the sidebar's platform status card. */
  footer?: ReactNode;
  /** Hides a custom sidebar when a non-Command top bar folds it away. */
  folded?: boolean;
}) {
  const isUnifiedCommand = !nav || nav === CMD_NAV;
  return (
    <DeskHost>
      <View style={styles.desk}>
        {isUnifiedCommand ? (
          <UnifiedCommandSidebar fallbackActive={active} fallbackSub={sub} footer={footer} />
        ) : folded ? null : (
          <CommandSide active={active} sub={sub} nav={nav} home={home} platform={false} footer={footer} />
        )}
        <View style={styles.column}>
          {top ?? <CommandTopBar search={search} me={me} nav={nav} unified={isUnifiedCommand} />}
          <CommandPage>{children}</CommandPage>
        </View>
      </View>
    </DeskHost>
  );
}

/**
 * The page title block, as on the Accounting page: the title and its line starting at the page's left edge, and the
 * page's controls on the right. The title is 32 on screen whatever scale the page is drawn at.
 */
export function CmdHead({ title, subtitle, right }: { title: string; subtitle: string; right?: ReactNode }) {
  const type = useTitleType();
  return (
    <View style={styles.head}>
      <View style={styles.flex}>
        <Text style={[styles.title, type.title]} {...PAGE_TITLE} numberOfLines={2}>
          {title}
        </Text>
        <Text style={[styles.subtitle, type.line]} numberOfLines={2}>
          {subtitle}
        </Text>
      </View>
      {right ? <View style={styles.headRight}>{right}</View> : null}
    </View>
  );
}

/** A Maple Command phone page: header, scrolling body and an optional fixed footer. */
export function CommandPhone({ me, children, footer }: { me: CmdMe; children: ReactNode; footer?: ReactNode }) {
  return (
    <View style={styles.phoneRoot}>
      <ScrollView contentContainerStyle={styles.phoneScroll} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}

export { isCommandRefPath } from '@/lib/portal-frame';

/**
 * Consistent mobile bottom bar for Platform Admin (Maple Command & Platform Finance).
 * Never mutates tab destinations per page; More opens the full grouped administration menu.
 */
export function commandTabs(_path: string, design = DESIGN_DATA): readonly PortalTab[] {
  return [
    { label: 'Home', icon: 'home', href: '/' },
    { label: 'Overview', icon: 'chart', href: '/command/overview' },
    { label: 'Trust', icon: 'verified', href: '/command/trust-queue', badge: sample(47, design) },
    { label: 'Finance', icon: 'wallet', href: '/command/finance/revenue' },
    { label: 'More', icon: 'more', href: '/more' },
  ];
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  desk: { flexDirection: 'row', flex: 1, minHeight: '100%', backgroundColor: CANVAS },
  side: { width: 214, paddingTop: 14, paddingHorizontal: 12, paddingBottom: 18, backgroundColor: SIDEBAR },
  logo: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 6, marginBottom: 18 },
  leaf: { width: 38, height: 38 },
  brand: { fontSize: 22, fontWeight: '800', color: WHITE, lineHeight: 25 },
  brandSub: { fontSize: 11.5, fontWeight: '600', color: WHITE },
  items: { gap: 1 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 37, paddingHorizontal: 9, borderRadius: 9 },
  itemOn: { backgroundColor: SIDEBAR_ACTIVE },
  itemHover: { backgroundColor: Overlay.whiteA7 },
  itemText: { flex: 1, minWidth: 0, fontSize: 14, color: WHITE },
  itemTextOn: { fontWeight: '700', color: WHITE },
  child: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 31, marginTop: 2, marginLeft: 4, paddingHorizontal: 8, borderRadius: 8 },
  childOn: { backgroundColor: SIDEBAR_ACTIVE },
  childText: { flex: 1, minWidth: 0, fontSize: 12.5, color: SIDEBAR_TEXT },
  bullet: { fontSize: 13, color: SIDEBAR_TEXT },
  count: { minWidth: 22, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 10, backgroundColor: Overlay.whiteA18, alignItems: 'center' },
  countOn: { backgroundColor: WHITE },
  countText: { fontSize: 11.5, fontWeight: '700', color: WHITE },
  countTextOn: { color: NAVY },
  sideRule: { height: 1, marginVertical: 12, backgroundColor: Overlay.whiteA12 },
  healthDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: Maple.success },
  status: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 'auto', padding: 11, borderRadius: 12, backgroundColor: Overlay.whiteA7, borderWidth: 1, borderColor: Overlay.whiteA10 },
  statusIcon: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.successText },
  statusTitle: { fontSize: 13, fontWeight: '700', color: WHITE },
  statusBody: { marginTop: 2, fontSize: 11.5, color: SIDEBAR_TEXT },
  column: { flex: 1, minWidth: 0 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 16, height: 62, paddingHorizontal: 22, backgroundColor: WHITE, borderBottomWidth: 1, borderColor: LINE },
  topLayer: { zIndex: 40 },
  searchWrap: { position: 'relative', zIndex: 50 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, width: 600, height: 38, paddingHorizontal: 14, borderRadius: 10, backgroundColor: Maple.blueSoft },
  searchInput: { flex: 1, minWidth: 0, height: 38, paddingVertical: 0, fontSize: 13.5, color: NAVY },
  jumpMenu: { position: 'absolute', top: 44, left: 0, right: 0, borderRadius: 10, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE, paddingVertical: 6, zIndex: 60 },
  jumpRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 9 },
  jumpLabel: { fontSize: 13, fontWeight: '600', color: NAVY },
  jumpGroup: { fontSize: 11.5, color: MUTED },
  jumpEmpty: { paddingHorizontal: 14, paddingVertical: 10, fontSize: 12.5, color: MUTED },
  kbd: { fontSize: 12, color: BODY },
  live: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 32, paddingHorizontal: 12, borderRadius: 8, backgroundColor: Maple.successSoft },
  liveSmall: { height: 28, paddingHorizontal: 9 },
  liveDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: Maple.successText },
  liveText: { fontSize: 14, fontWeight: '600', color: Maple.successText },
  liveTextSmall: { fontSize: 13 },
  me: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, borderLeftWidth: 1, borderColor: LINE },
  meAvatar: { width: 44, height: 44, borderRadius: 22 },
  meInitials: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSoft },
  meInitialsText: { fontSize: 15, fontWeight: '800', color: NAVY },
  meName: { fontSize: 14.5, fontWeight: '700', color: NAVY },
  meRole: { marginTop: 1, fontSize: 12.5, color: BODY },
  main: { paddingHorizontal: PAGE_GUTTER, paddingTop: PAGE_TOP, paddingBottom: 30 },
  page: { gap: 14 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  // The sizes come from `useTitleType`: 32 and 15.5 on screen.
  title: { fontWeight: '800', color: NAVY },
  subtitle: { marginTop: 2, color: MUTED },
  headRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  phoneRoot: { flex: 1, backgroundColor: CANVAS },
  phoneScroll: { padding: 16, paddingBottom: 30, gap: 14 },
});
