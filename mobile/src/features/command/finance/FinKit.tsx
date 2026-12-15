/**
 * The Platform Finance workspace (Maple Command › Finance).
 *
 * Uses the single authoritative Maple Command sidebar (no independent FIN_NAV menu) while
 * keeping Platform Finance's top bar and page layouts intact.
 */
import { Image } from '@/components/picture';
import { type ReactNode, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { CMD_NAV, CommandDesk, CommandPhone, initialsOf, type NavGroup } from '@/features/command/kit/CommandFrame';
import { searchCommandNav } from '@/features/command/navigation/command-navigation';
import { toggleCommandSidebarCollapsed, useCommandNavState } from '@/features/command/navigation/command-navigation-state';
import { Bell } from '@/features/portal/PortalFrame';
import { BLUE, BODY, LINE, MUTED, NAVY, WHITE } from '@/features/portal/tokens';
import { PageHead } from '@/features/school/kit/AdminKit';
import { useOptionalCanOpen } from '@/lib/access/use-role';
import type { IconName } from '@/lib/icons';
import { useSwitcher } from '@/lib/switcher-context';
import { Maple } from '@/constants/maple';

export * from './FinParts';

/** The finance references are drawn 1672 wide; pages lay out at that width and scale to the window. */
export const FIN_WIDTH = 1672;

/**
 * Retired independent Finance sidebar definition: aliases the single authoritative Maple Command
 * navigation registry so Command and Finance always present the exact same sidebar.
 */
export const FIN_NAV: readonly NavGroup[] = CMD_NAV;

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

/** The finance top bar: sidebar compact-rail toggle, unified search, workspace chip, alerts, help and director. */
function FinTopBar({ search, me, collapsed, onToggleSidebar }: { search: string; me: Me; collapsed: boolean; onToggleSidebar: () => void }) {
  const switcher = useSwitcher();
  const may = useOptionalCanOpen();
  const [query, setQuery] = useState('');
  const matches = useMemo(
    () =>
      searchCommandNav(query, { may: may ?? undefined }).map(({ item, groupLabel }) => ({
        label: item.label,
        group: groupLabel,
        href: item.href,
      })),
    [query, may],
  );
  const jump = (href: string) => {
    setQuery('');
    router.push(href as never);
  };
  return (
    <View style={[styles.top, styles.topLayer]}>
      <Pressable
        onPress={onToggleSidebar}
        accessibilityRole="button"
        accessibilityLabel={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        accessibilityState={{ expanded: !collapsed }}
        hitSlop={8}>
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

/** A Platform Finance desktop page using the single unified Maple Command sidebar. */
export function FinDesk({ c, sub, search, children }: { c: FinFrame; sub: string; search: string; promo?: Promo; children: ReactNode }) {
  const me = c.platformFinance.me;
  const navState = useCommandNavState();
  const top = (
    <FinTopBar
      search={search}
      me={me}
      collapsed={navState.collapsed}
      onToggleSidebar={toggleCommandSidebarCollapsed}
    />
  );
  return (
    <CommandDesk me={me} search={search} active="Finance" sub={sub} top={top} width={FIN_WIDTH}>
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
});
