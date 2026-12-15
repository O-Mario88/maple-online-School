import { Image } from '@/components/picture';
import { router } from 'expo-router';
import { type ReactNode, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Bell, DeskHost } from '@/features/portal/PortalFrame';
import type { PortalTab } from '@/features/portal/PortalFrame';
import { BLUE, BODY, CANVAS, LINE, MUTED, NAVY, WHITE } from '@/features/portal/tokens';
import { useOptionalCanOpen } from '@/lib/access/use-role';
import type { IconName } from '@/lib/icons';
import { useSwitcher } from '@/lib/switcher-context';
import { toast } from '@/lib/toast';
import { openMenuPage } from '@/lib/menu-nav';
import { DESIGN_DATA } from '@/lib/mock';

import { SIDEBAR, SIDEBAR_ACTIVE, SIDEBAR_TEXT } from './tokens';
import { Maple } from '@/constants/maple';
import { MapleLogo } from '@/components/brand/MapleLogo';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { Overlay } from '@/constants/palette';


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

/** The Maple Command sidebar, shared by every page. Items without a page of their own open the closest one. */
/** A count from the design's sample: shown in design builds, never in a real build, which has no such figure yet. */
const sample = (n: number, design: boolean) => (design ? n : undefined);

/** The Maple Command sidebar; design builds show the sample's Trust & Safety counts. */
export function cmdNav(design: boolean): readonly NavGroup[] {
  return [
  { label: 'Overview', icon: 'home', href: '/command/overview' },
  { label: 'Users & Growth', icon: 'people', href: '/command/overview' },
  { label: 'Institutions', icon: 'building', href: '/command/institutions' },
  { label: 'Schools', icon: 'school', href: '/command/institutions' },
  { label: 'Classes (Live)', icon: 'screen', href: '/command/ops' },
  { label: 'Curricula', icon: 'book', href: '/command/curricula' },
  { label: 'Learning & Academic', icon: 'library', href: '/command/alignment' },
  { label: 'Engagement', icon: 'sparkle', href: '/command/overview' },
  { label: 'Commerce (GMV)', icon: 'cart', href: '/command/finance/revenue' },
  { label: 'Retention', icon: 'sync', href: '/command/overview' },
  { label: 'Regions', icon: 'globe', href: '/command/institutions' },
  { label: 'Reports', icon: 'chart', href: '/command/finance/reports' },
  {
    label: 'Finance',
    icon: 'wallet',
    children: [
      { label: 'Revenue & Escrow', href: '/command/finance/revenue' },
      { label: 'Subscriptions', href: '/command/finance/subscriptions' },
      { label: 'Transactions', href: '/command/finance/transactions' },
      { label: 'Settlements', href: '/command/finance/settlements' },
      { label: 'Receivables', href: '/command/finance/receivables' },
      { label: 'Revenue Recognition', href: '/command/finance/revenue-recognition' },
      { label: 'Contracts', href: '/command/finance/contracts' },
      { label: 'Payouts', href: '/command/finance/payouts' },
      { label: 'Teacher Payables', href: '/command/finance/teacher-payables' },
      { label: 'Invoices', href: '/command/finance/invoices' },
      { label: 'Expenses', href: '/command/finance/expenses' },
      { label: 'Payroll', href: '/command/finance/payroll' },
      { label: 'General Ledger', href: '/command/finance/accounting' },
      { label: 'Forecasting', href: '/command/finance/forecast' },
      { label: 'Reports', href: '/command/finance/reports' },
      { label: 'Profitability', href: '/command/finance/profitability' },
      { label: 'Integrations', href: '/command/finance/integrations' },
      { label: 'Tax & Compliance', href: '/command/finance/tax' },
    ],
  },
  {
    label: 'Operations',
    icon: 'settings',
    children: [{ label: 'System Operations', href: '/command/ops' }, { label: 'LiveKit Health', href: '/command/ops' }, { label: 'Job Queues (River)', href: '/command/ops' }, { label: 'Infrastructure', href: '/command/ops' }, { label: 'Alerts & Incidents', href: '/command/ops' }],
  },
  {
    label: 'Security',
    icon: 'shield',
    children: [
      { label: 'Security Dashboard', href: '/command/security' },
      { label: 'Audit Logs', href: '/command/security/audit-logs' },
      { label: 'Data Requests', href: '/command/security/data-requests' },
      { label: 'Support Escalations', href: '/command/security/support' },
    ],
  },
  {
    label: 'Trust & Safety',
    icon: 'verified',
    href: '/command/trust',
    children: [
      { label: 'Verification Queue', href: '/command/trust-queue', count: sample(47, design) },
      { label: 'Flagged Content', href: '/command/trust', count: sample(12, design) },
      { label: 'Safeguarding Alerts', href: '/command/trust', count: sample(5, design) },
      { label: 'Appeals', href: '/command/trust', count: sample(3, design) },
      { label: 'Policy Rules', href: '/command/trust' },
      { label: 'Audit Log', href: '/command/security/audit-logs' },
    ],
  },
  {
    label: 'Communications',
    icon: 'chat',
    children: [
      { label: 'Messages', href: '/command/communications' },
      { label: 'Announcements', href: '/command/communications/announcements' },
      { label: 'Broadcasts', href: '/command/communications/broadcasts' },
      { label: 'Templates', href: '/command/communications/announcements' },
      { label: 'Notification Logs', href: '/command/communications/broadcasts' },
    ],
  },
  ];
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
                accessibilityState={{ selected: here }}>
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

function CommandTopBar({ search, me, nav }: { search: string; me: CmdMe; nav: readonly NavGroup[] }) {
  const may = useOptionalCanOpen();
  const [query, setQuery] = useState('');
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const allowed = may ? filterNavForRole(nav, may) : nav;
    return flattenNav(allowed)
      .filter((item) => `${item.label} ${item.group ?? ''} ${item.href}`.toLowerCase().includes(q))
      .slice(0, 8);
  }, [nav, may, query]);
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
 * A dark-sidebar desktop page: the sidebar, the top bar and the page. Maple Command uses its own
 * menu; school accounting pages pass theirs with `nav` and `home`.
 */
export function CommandDesk({
  me,
  search,
  active,
  sub,
  children,
  nav = CMD_NAV,
  home = '/command/overview',
  top,
  footer,
  width,
  folded = false,
}: {
  me: CmdMe;
  search: string;
  active: string;
  sub?: string;
  children: ReactNode;
  nav?: readonly NavGroup[];
  home?: string;
  /** Replaces the command top bar (the Platform Finance workspace has its own). */
  top?: ReactNode;
  /** Replaces the sidebar's platform status card. */
  footer?: ReactNode;
  /** Lay the page out at this reference width and scale it to the window (the finance references are 1672 wide). */
  width?: number;
  /** Hides the sidebar, for a top bar whose menu button folds it away. */
  folded?: boolean;
}) {
  return (
    <DeskHost minWidth={width}>
      <View style={styles.desk}>
        {folded ? null : <CommandSide active={active} sub={sub} nav={nav} home={home} platform={nav === CMD_NAV} footer={footer} />}
        <View style={styles.column}>
          {top ?? <CommandTopBar search={search} me={me} nav={nav} />}
          <View style={styles.main}>{children}</View>
        </View>
      </View>
    </DeskHost>
  );
}

/** The page title block: icon, "Maple Command › Section", the title and its line, and controls on the right. */
export function CmdHead({ icon, title, subtitle, section, right, root = 'Maple Command' }: { icon: IconName; title: string; subtitle: string; section?: string; right?: ReactNode; root?: string }) {
  return (
    <View style={styles.head}>
      <View style={styles.headIcon}>
        <Icon name={icon} size={34} color={BLUE} />
      </View>
      <View style={styles.flex}>
        <View style={styles.crumbs}>
          <Text style={styles.crumb}>{root}</Text>
          {section ? (
            <>
              <Icon name="chevronRight" size={12} color={MUTED} />
              <Text style={styles.crumbOn}>{section}</Text>
            </>
          ) : null}
        </View>
        <Text style={styles.title} {...PAGE_TITLE} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.subtitle} numberOfLines={2}>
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

/** The command phone tab bar: Overview, Trust, this page's section, Finance or Security, and More. */
export function commandTabs(path: string, design = DESIGN_DATA): readonly PortalTab[] {
  const overview: PortalTab = { label: 'Overview', icon: 'home', href: '/command/overview' };
  const trust: PortalTab = { label: 'Trust', icon: 'verified', href: path.startsWith('/command/trust') ? path : '/command/trust-queue', badge: sample(47, design) };
  const schools: PortalTab = { label: 'Schools', icon: 'building', href: '/command/institutions' };
  const finance: PortalTab = { label: 'Finance', icon: 'wallet', href: path.startsWith('/command/finance') ? path : '/command/finance/revenue' };
  const security: PortalTab = { label: 'Security', icon: 'shield', href: path.startsWith('/command/security') ? path : '/command/security' };
  const more: PortalTab = { label: 'More', icon: 'more', href: '/more' };
  if (path.startsWith('/command/security')) return [overview, trust, schools, security, more];
  if (path === '/command/ops') return [overview, trust, { label: 'Ops', icon: 'pulse', href: path }, finance, more];
  if (path.startsWith('/command/communications')) return [overview, trust, { label: 'Messages', icon: 'chat', href: path }, finance, more];
  if (path === '/command/curricula') return [overview, trust, { label: 'Curricula', icon: 'book', href: path }, finance, more];
  if (path === '/command/alignment') return [overview, trust, { label: 'Review', icon: 'library', href: path }, finance, more];
  return [overview, trust, schools, finance, more];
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
  main: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 30, gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 8 },
  headIcon: { width: 48, alignItems: 'center' },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  crumb: { fontSize: 12.5, color: NAVY },
  crumbOn: { fontSize: 12.5, color: BODY },
  title: { marginTop: 1, fontSize: 28, fontWeight: '800', color: NAVY, letterSpacing: -0.4 },
  subtitle: { marginTop: 2, fontSize: 14.5, color: BODY },
  headRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  phoneRoot: { flex: 1, backgroundColor: CANVAS },
  phoneScroll: { padding: 16, paddingBottom: 30, gap: 14 },
});
