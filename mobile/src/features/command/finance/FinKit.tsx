/**
 * The Platform Finance workspace (Maple Command › Finance) as the design draws it: its sidebar, top bar and promo
 * card. Every finance desktop page sits in FinDesk; every phone page in FinPhone. The building blocks its pages
 * share live in FinParts and are exported from here too.
 */
import { Image } from '@/components/picture';
import { type ReactNode, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { CommandDesk, CommandPhone, initialsOf, type NavGroup } from '@/features/command/kit/CommandFrame';
import { Bell } from '@/features/portal/PortalFrame';
import { BLUE, BODY, LINE, MUTED, NAVY, WHITE } from '@/features/portal/tokens';
import { PageHead } from '@/features/school/kit/AdminKit';
import type { IconName } from '@/lib/icons';
import { useSwitcher } from '@/lib/switcher-context';
import { Maple } from '@/constants/maple';
import { Overlay } from '@/constants/palette';

export * from './FinParts';

const F = '/command/finance';
/** The finance references are drawn 1672 wide; pages lay out at that width and scale to the window. */
export const FIN_WIDTH = 1672;

/** The Platform Finance sidebar, aligned with Maple Command so every admin page is one click away. */
export const FIN_NAV: readonly NavGroup[] = [
  { label: 'Dashboard', icon: 'home', href: '/command/overview' },
  { label: 'Users & Institutions', icon: 'people', href: '/command/institutions' },
  { label: 'Learning & Content', icon: 'book', href: '/command/curricula' },
  { label: 'Curriculum Review', icon: 'library', href: '/command/alignment' },
  { label: 'Marketplace', icon: 'cart', href: `${F}/revenue` },
  {
    label: 'Finance',
    icon: 'wallet',
    children: [
      { label: 'Finance Home', href: `${F}/revenue` },
      { label: 'Auto Accountant', href: `${F}/accounting` },
      { label: 'Revenue & Earnings', href: `${F}/revenue` },
      { label: 'Subscriptions', href: `${F}/subscriptions` },
      { label: 'Transactions', href: `${F}/transactions` },
      { label: 'Settlements', href: `${F}/settlements` },
      { label: 'Receivables', href: `${F}/receivables` },
      { label: 'Revenue Recognition', href: `${F}/revenue-recognition` },
      { label: 'Contracts', href: `${F}/contracts` },
      { label: 'Payouts', href: `${F}/payouts` },
      { label: 'Teacher Payables', href: `${F}/teacher-payables` },
      { label: 'Invoices', href: `${F}/invoices` },
      { label: 'Treasury', href: `${F}/forecast` },
      { label: 'Expenses', href: `${F}/expenses` },
      { label: 'Payroll', href: `${F}/payroll` },
      { label: 'Accounting', href: `${F}/accounting` },
      { label: 'Forecasting', href: `${F}/forecast` },
      { label: 'Reports', href: `${F}/reports` },
      { label: 'Close & Periods', href: `${F}/accounting` },
      { label: 'Profitability', href: `${F}/profitability` },
      { label: 'Integrations', href: `${F}/integrations` },
      { label: 'Tax & Compliance', href: `${F}/tax` },
    ],
  },
  {
    label: 'Operations',
    icon: 'settings',
    href: '/command/ops',
    children: [{ label: 'System Operations', href: '/command/ops' }],
  },
  {
    label: 'Security',
    icon: 'shield',
    href: '/command/security',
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
      { label: 'Trust Hub', href: '/command/trust' },
      { label: 'Verification Queue', href: '/command/trust-queue' },
    ],
  },
  {
    label: 'Communications',
    icon: 'chat',
    href: '/command/communications',
    children: [
      { label: 'Messages', href: '/command/communications' },
      { label: 'Announcements', href: '/command/communications/announcements' },
      { label: 'Broadcasts', href: '/command/communications/broadcasts' },
    ],
  },
  { label: 'Settings', icon: 'settings', href: `${F}/integrations` },
];

/** The person signed in, as the finance frame draws them; a real build has no photo, so it draws their initials. */
export interface FinMe {
  name: string;
  role: string;
  avatar?: number;
  notifications: number;
}

/** What the finance frame needs from a page's data: only the person signed in. */
export interface FinFrame {
  platformFinance: { me: FinMe };
}

type Me = FinMe;

/** The finance top bar: menu, search, the Platform Finance workspace chip, alerts, help and the director. */
function FinTopBar({ search, me, folded, onMenu }: { search: string; me: Me; folded: boolean; onMenu: () => void }) {
  const switcher = useSwitcher();
  const [query, setQuery] = useState('');
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const items: { label: string; group?: string; href: string }[] = [];
    for (const g of FIN_NAV) {
      if (g.href) items.push({ label: g.label, href: g.href });
      for (const c of g.children ?? []) {
        if (c.href) items.push({ label: c.label, group: g.label, href: c.href });
      }
    }
    return items.filter((item) => `${item.label} ${item.group ?? ''} ${item.href}`.toLowerCase().includes(q)).slice(0, 8);
  }, [query]);
  const jump = (href: string) => {
    setQuery('');
    router.push(href as never);
  };
  return (
    <View style={[styles.top, styles.topLayer]}>
      <Pressable onPress={onMenu} accessibilityRole="button" accessibilityLabel="Menu" accessibilityState={{ expanded: !folded }} hitSlop={8}>
        <Icon name="menu" size={24} color={BLUE} />
      </Pressable>
      <View style={styles.searchWrap}>
        <View style={styles.search}>
          <Icon name="search" size={18} color={BLUE} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => {
              if (matches[0]) jump(matches[0].href);
            }}
            placeholder={search}
            placeholderTextColor={MUTED}
            accessibilityLabel="Search finance"
          />
        </View>
        {query.trim() ? (
          <View style={styles.jumpMenu}>
            {matches.length === 0 ? (
              <Text style={styles.jumpEmpty}>No matching Finance pages</Text>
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
      <Pressable style={styles.chip} onPress={switcher?.open} accessibilityRole="button" accessibilityLabel="Workspace: Platform Finance" accessibilityHint="Opens the mode switcher">
        <Icon name="globe" size={17} color={BLUE} />
        <Text style={styles.chipText}>Platform Finance</Text>
        <Icon name="chevronDown" size={14} color={NAVY} />
      </Pressable>
      <Bell count={me.notifications} size={25} />
      <Pressable onPress={() => router.push('/help')} accessibilityRole="link" accessibilityLabel="Help" hitSlop={8}>
        <Icon name="help" size={24} color={BLUE} />
      </Pressable>
      <Pressable style={styles.me} onPress={switcher?.open} accessibilityRole="button" accessibilityHint="Opens the mode switcher" testID="signed-in-person">
        {me.avatar ? (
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
    </View>
  );
}

export interface Promo {
  icon: IconName;
  color: string;
  title: string;
  body: string;
}

function FinPromo({ p }: { p: Promo }) {
  return (
    <View style={styles.promo} accessible accessibilityLabel={`${p.title}. ${p.body}`}>
      <View style={[styles.promoIcon, { backgroundColor: p.color }]}>
        <Icon name={p.icon} size={30} color={WHITE} />
      </View>
      <Text style={styles.promoTitle}>{p.title}</Text>
      <Text style={styles.promoBody}>{p.body}</Text>
    </View>
  );
}

/** A Platform Finance desktop page. */
export function FinDesk({ c, sub, search, promo, children }: { c: FinFrame; sub: string; search: string; promo: Promo; children: ReactNode }) {
  const me = c.platformFinance.me;
  const [folded, setFolded] = useState(false);
  const top = <FinTopBar search={search} me={me} folded={folded} onMenu={() => setFolded((f) => !f)} />;
  return (
    <CommandDesk me={me} search={search} active="Finance" sub={sub} nav={FIN_NAV} top={top} footer={<FinPromo p={promo} />} width={FIN_WIDTH} folded={folded}>
      {children}
    </CommandDesk>
  );
}

/** A Platform Finance phone page. */
export function FinPhone({ c, title, subtitle, children, footer, onBack }: { c: FinFrame; title: string; subtitle: string; children: ReactNode; footer?: ReactNode; onBack?: () => void }) {
  return (
    <CommandPhone me={c.platformFinance.me} footer={footer}>
      <PageHead title={title} subtitle={subtitle} phone onBack={onBack} />
      {children}
    </CommandPhone>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 18, height: 62, paddingHorizontal: 22, backgroundColor: WHITE, borderBottomWidth: 1, borderColor: LINE },
  topLayer: { zIndex: 40 },
  searchWrap: { position: 'relative', zIndex: 50 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, width: 640, height: 38, paddingHorizontal: 14, borderRadius: 10, backgroundColor: Maple.blueSoft },
  searchInput: { flex: 1, minWidth: 0, height: 38, paddingVertical: 0, fontSize: 13.5, color: NAVY },
  jumpMenu: { position: 'absolute', top: 44, left: 0, right: 0, borderRadius: 10, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE, paddingVertical: 6, zIndex: 60 },
  jumpRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 9 },
  jumpLabel: { fontSize: 13, fontWeight: '600', color: NAVY },
  jumpGroup: { fontSize: 11.5, color: MUTED },
  jumpEmpty: { paddingHorizontal: 14, paddingVertical: 10, fontSize: 12.5, color: MUTED },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 36, paddingHorizontal: 12, borderRadius: 9, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  chipText: { fontSize: 13.5, fontWeight: '700', color: NAVY },
  me: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, borderLeftWidth: 1, borderColor: LINE },
  meAvatar: { width: 44, height: 44, borderRadius: 22 },
  meInitials: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSoft },
  meInitialsText: { fontSize: 15, fontWeight: '800', color: NAVY },
  meName: { fontSize: 14.5, fontWeight: '700', color: NAVY },
  meRole: { marginTop: 1, fontSize: 12.5, color: BODY },
  promo: { alignItems: 'center', gap: 8, marginTop: 'auto', paddingVertical: 18, paddingHorizontal: 12, borderRadius: 14, backgroundColor: Overlay.whiteA7, borderWidth: 1, borderColor: Overlay.whiteA10 },
  promoIcon: { width: 54, height: 54, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  promoTitle: { fontSize: 18, lineHeight: 22, fontWeight: '800', color: WHITE, textAlign: 'center' },
  promoBody: { fontSize: 12.5, lineHeight: 18, color: Maple.blueLine, textAlign: 'center' },
});
