/**
 * Unified Platform Admin sidebar shared across every Maple Command and Platform Finance page.
 *
 * Implements the approved compact specification:
 * - Expanded width: 232px; collapsed icon rail: 70px with hover/click flyout & Escape dismissal.
 * - Colour family: Maple.navyDeep background, Maple.blue active item, white primary text, Maple.onBlueMuted secondary text,
 *   3px Maple accent active indicator bar, subtle translucent white hover & dividers.
 * - Independent group expand/collapse (never redirects on group toggle), automatic expansion of the active
 *   parent group, Finance compact non-clickable subsection headings, and preserved scroll offset.
 */
import { router, usePathname } from 'expo-router';
import { type ComponentRef, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { MapleLogo } from '@/components/brand/MapleLogo';
import { Icon } from '@/components/icon';
import { Maple } from '@/constants/maple';
import { Overlay } from '@/constants/palette';
import { NAVY, WHITE } from '@/features/portal/tokens';
import { useCanOpen, useOptionalCanOpen } from '@/lib/access/use-role';
import { openMenuPage } from '@/lib/menu-nav';
import { DESIGN_DATA } from '@/lib/mock';
import {
  fetchSidebarNavigation,
  type SidebarHealthPayload,
} from '@/lib/navigation-prefs-api';

import {
  buildVisibleCommandNav,
  resolveActiveCommandItem,
} from './command-navigation';
import {
  ensureCommandGroupExpanded,
  hydrateCommandNavState,
  setCommandActiveFlyout,
  setCommandSidebarScrollOffset,
  toggleCommandGroup,
  toggleCommandSidebarCollapsed,
  useCommandNavState,
} from './command-navigation-state';
import type {
  CommandNavItem,
  VisibleCommandGroup,
} from './command-navigation-types';

const SIDEBAR_BG = Maple.navyDeep;
const ACTIVE_BG = Maple.blue;
const SECONDARY_TEXT = Maple.onBlueMuted;
const MUTED_DISABLED = Overlay.tintC9D4E2A45;
const ACCENT_BAR = Maple.blueLine;

const EXPANDED_WIDTH = 232;
const COLLAPSED_WIDTH = 70;
const useSafeCanOpen = typeof useOptionalCanOpen === 'function' ? useOptionalCanOpen : useCanOpen;

export interface UnifiedCommandSidebarProps {
  /** Fallback active group/item label when rendered outside Expo Router pathname (e.g. unit tests). */
  fallbackActive?: string;
  /** Fallback sub-item label when rendered outside Expo Router pathname. */
  fallbackSub?: string;
  /** Optional custom footer; defaults to the compact Platform Status card. */
  footer?: ReactNode;
  /** Live health status from Ops when available; avoids claiming healthy without telemetry. */
  healthStatus?: 'healthy' | 'degraded' | 'unavailable';
  /** Show unavailable destinations as disabled entries (defaults to false in production). */
  showUnavailable?: boolean;
}

function openItem(item: CommandNavItem) {
  if (item.status !== 'available') return;
  setCommandActiveFlyout(null);
  openMenuPage(item.href as never);
}

function ChildRow({
  item,
  selected,
  design,
  liveBadges,
}: {
  item: CommandNavItem;
  selected: boolean;
  design: boolean;
  liveBadges?: Record<string, number>;
}) {
  const disabled = item.status !== 'available';
  const count = design ? item.designCount : liveBadges?.[item.id];
  return (
    <Pressable
      disabled={disabled}
      style={({ hovered }) => [
        styles.child,
        selected && styles.rowActive,
        hovered && !selected && !disabled && styles.rowHover,
        disabled && styles.rowDisabled,
      ]}
      onPress={() => openItem(item)}
      accessibilityRole="menuitem"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={disabled && item.unavailableReason ? `${item.label}. ${item.unavailableReason}` : item.label}>
      {selected ? <View style={styles.activeBar} /> : null}
      <View style={styles.childIndentDot} />
      <Text
        style={[
          styles.childText,
          selected && styles.rowTextActive,
          disabled && styles.textDisabled,
        ]}
        numberOfLines={1}>
        {item.label}
      </Text>
      {count ? (
        <View style={[styles.count, selected && styles.countActive]}>
          <Text style={[styles.countText, selected && styles.countTextActive]}>{count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function ExpandedGroup({
  entry,
  activeItemId,
  activeGroupId,
  expanded,
  design,
  liveBadges,
}: {
  entry: VisibleCommandGroup;
  activeItemId?: string;
  activeGroupId?: string;
  expanded: boolean;
  design: boolean;
  liveBadges?: Record<string, number>;
}) {
  const { group } = entry;
  const parentActive = activeGroupId === group.id;

  return (
    <View style={styles.groupBlock}>
      <Pressable
        style={({ hovered }) => [
          styles.primaryRow,
          parentActive && styles.parentActiveRow,
          hovered && styles.rowHover,
        ]}
        onPress={() => toggleCommandGroup(group.id)}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${group.label} navigation group`}>
        <Icon name={group.icon} size={18} color={parentActive ? WHITE : SECONDARY_TEXT} />
        <Text style={[styles.primaryText, parentActive && styles.parentActiveText]} numberOfLines={1}>
          {group.label}
        </Text>
        <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={14} color={SECONDARY_TEXT} />
      </Pressable>

      {expanded ? (
        <View style={styles.childrenWrap} role="menu" aria-label={`${group.label} pages`}>
          {entry.subsections ? (
            entry.subsections.map((sub) => (
              <View key={sub.subsection.id} style={styles.subsectionBlock}>
                <Text style={styles.subsectionHeading} accessibilityRole="header">
                  {sub.subsection.label}
                </Text>
                {sub.items.map((item) => (
                  <ChildRow
                    key={item.id}
                    item={item}
                    selected={item.id === activeItemId}
                    design={design}
                    liveBadges={liveBadges}
                  />
                ))}
              </View>
            ))
          ) : (
            entry.items.map((item) => (
              <ChildRow
                key={item.id}
                item={item}
                selected={item.id === activeItemId}
                design={design}
                liveBadges={liveBadges}
              />
            ))
          )}
        </View>
      ) : null}
    </View>
  );
}

function CollapsedFlyout({
  entry,
  activeItemId,
  design,
  liveBadges,
}: {
  entry: VisibleCommandGroup;
  activeItemId?: string;
  design: boolean;
  liveBadges?: Record<string, number>;
}) {
  return (
    <View style={styles.flyout} accessibilityRole="menu" accessibilityLabel={`${entry.group.label} menu`}>
      <View style={styles.flyoutHeader}>
        <Text style={styles.flyoutTitle}>{entry.group.label}</Text>
        <Pressable
          onPress={() => setCommandActiveFlyout(null)}
          accessibilityRole="button"
          accessibilityLabel="Close submenu"
          hitSlop={8}>
          <Icon name="close" size={14} color={SECONDARY_TEXT} />
        </Pressable>
      </View>
      <ScrollView style={styles.flyoutScroll} showsVerticalScrollIndicator={false}>
        {entry.subsections
          ? entry.subsections.map((sub) => (
              <View key={sub.subsection.id} style={styles.subsectionBlock}>
                <Text style={styles.subsectionHeading}>{sub.subsection.label}</Text>
                {sub.items.map((item) => (
                  <ChildRow
                    key={item.id}
                    item={item}
                    selected={item.id === activeItemId}
                    design={design}
                    liveBadges={liveBadges}
                  />
                ))}
              </View>
            ))
          : entry.items.map((item) => (
              <ChildRow
                key={item.id}
                item={item}
                selected={item.id === activeItemId}
                design={design}
                liveBadges={liveBadges}
              />
            ))}
      </ScrollView>
    </View>
  );
}

export function UnifiedCommandSidebar({
  fallbackActive,
  fallbackSub,
  footer,
  healthStatus,
  showUnavailable = false,
}: UnifiedCommandSidebarProps) {
  const pathname = usePathname();
  const may = useSafeCanOpen();
  const navState = useCommandNavState();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const restoredScroll = useRef(false);
  const [liveHealth, setLiveHealth] = useState<SidebarHealthPayload | null>(null);
  const [liveBadges, setLiveBadges] = useState<Record<string, number> | undefined>(undefined);

  // Hydrate persisted sidebar preferences, live platform health, and queue badges from the Go API.
  useEffect(() => {
    let active = true;
    void fetchSidebarNavigation('command').then((payload) => {
      if (!active || !payload) return;
      hydrateCommandNavState(payload.collapsed, payload.expanded_groups);
      if (payload.health) setLiveHealth(payload.health);
      if (payload.badges) setLiveBadges(payload.badges);
    });
    return () => {
      active = false;
    };
  }, []);

  const visible = useMemo(
    () => buildVisibleCommandNav({ design: DESIGN_DATA, showUnavailable, may: may ?? undefined }),
    [may, showUnavailable],
  );

  const activeMatch = useMemo(
    () => resolveActiveCommandItem(pathname, fallbackActive, fallbackSub),
    [pathname, fallbackActive, fallbackSub],
  );

  // Auto-expand active item's parent group on URL load, refresh, search jump, or back/forward.
  useEffect(() => {
    if (activeMatch?.groupId) {
      ensureCommandGroupExpanded(activeMatch.groupId);
    }
  }, [activeMatch?.groupId]);

  // Dismiss collapsed flyout on Escape key on web.
  useEffect(() => {
    if (Platform.OS !== 'web' || !navState.activeFlyoutGroup) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCommandActiveFlyout(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navState.activeFlyoutGroup]);

  // Restore saved scroll offset when sidebar mounts on a new route.
  useEffect(() => {
    if (!restoredScroll.current && navState.scrollOffset > 0) {
      restoredScroll.current = true;
      scrollRef.current?.scrollTo({ y: navState.scrollOffset, animated: false });
    }
  }, [navState.scrollOffset]);

  const collapsed = navState.collapsed;
  const activeItemId = activeMatch?.item.id;
  const activeGroupId = activeMatch?.groupId;

  const effectiveHealth = healthStatus ?? liveHealth?.status ?? 'unavailable';
  const healthDotColor =
    effectiveHealth === 'healthy'
      ? Maple.success
      : effectiveHealth === 'degraded'
        ? Maple.error
        : SECONDARY_TEXT;
  const healthLabel =
    effectiveHealth === 'healthy'
      ? `System Health: ${liveHealth?.summary ?? 'operational'}`
      : effectiveHealth === 'degraded'
        ? `System Health: ${liveHealth?.summary ?? 'attention needed'}`
        : 'System Health: open System Operations';

  const flyoutEntry = collapsed && navState.activeFlyoutGroup
    ? visible.groups.find((g) => g.group.id === navState.activeFlyoutGroup) ?? null
    : null;

  return (
    <View style={[styles.side, collapsed && styles.sideCollapsed]} role="navigation" accessibilityLabel="Platform Admin Navigation">
      {/* Brand Header & Collapse Toggle */}
      <View style={[styles.logoRow, collapsed && styles.logoRowCollapsed]}>
        <Pressable
          style={styles.logoLink}
          onPress={() => openMenuPage('/' as never)}
          accessibilityRole="link"
          accessibilityLabel={collapsed ? 'Maple Online School Home' : undefined}>
          {collapsed ? (
            <View style={styles.collapsedMark}>
              <Icon name="home" size={20} color={WHITE} />
            </View>
          ) : (
            <MapleLogo markStyle={styles.leaf} onDark />
          )}
        </Pressable>
        <Pressable
          style={({ hovered }) => [styles.collapseBtn, hovered && styles.rowHover]}
          onPress={toggleCommandSidebarCollapsed}
          accessibilityRole="button"
          accessibilityLabel={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          accessibilityState={{ expanded: !collapsed }}
          hitSlop={6}>
          <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} size={15} color={SECONDARY_TEXT} />
        </Pressable>
      </View>

      <View style={styles.divider} />

      {/* Scrollable Navigation Tree */}
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={100}
        onScroll={(e) => setCommandSidebarScrollOffset(e.nativeEvent.contentOffset.y)}>
        {/* Top-level primary destinations (Home, Executive Overview) */}
        <View style={styles.sectionBlock} role="menu">
          {visible.topItems.map((item) => {
            const selected = item.id === activeItemId;
            return (
              <Pressable
                key={item.id}
                style={({ hovered }) => [
                  collapsed ? styles.railItem : styles.primaryRow,
                  selected && styles.rowActive,
                  hovered && !selected && styles.rowHover,
                ]}
                onPress={() => openItem(item)}
                accessibilityRole="menuitem"
                accessibilityState={{ selected }}
                accessibilityLabel={item.label}>
                {selected ? <View style={styles.activeBar} /> : null}
                <Icon name={item.icon} size={18} color={selected ? WHITE : SECONDARY_TEXT} />
                {collapsed ? null : (
                  <Text style={[styles.primaryText, selected && styles.rowTextActive]} numberOfLines={1}>
                    {item.label}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>

        {/* Expandable navigation groups */}
        {visible.groups.map((entry) => {
          if (collapsed) {
            const parentActive = activeGroupId === entry.group.id;
            const flyoutOpen = navState.activeFlyoutGroup === entry.group.id;
            return (
              <Pressable
                key={entry.group.id}
                style={({ hovered }) => [
                  styles.railItem,
                  (parentActive || flyoutOpen) && styles.rowActive,
                  hovered && !parentActive && styles.rowHover,
                ]}
                onPress={() => setCommandActiveFlyout(flyoutOpen ? null : entry.group.id)}
                accessibilityRole="button"
                accessibilityState={{ expanded: flyoutOpen }}
                accessibilityLabel={entry.group.label}>
                {parentActive ? <View style={styles.activeBar} /> : null}
                <Icon name={entry.group.icon} size={18} color={parentActive ? WHITE : SECONDARY_TEXT} />
              </Pressable>
            );
          }

          return (
            <ExpandedGroup
              key={entry.group.id}
              entry={entry}
              activeItemId={activeItemId}
              activeGroupId={activeGroupId}
              expanded={Boolean(navState.expandedGroups[entry.group.id])}
              design={DESIGN_DATA}
              liveBadges={liveBadges}
            />
          );
        })}

        {/* Standalone bottom items (only visible when showUnavailable is enabled) */}
        {visible.standaloneBottom.map((item) => {
          const disabled = item.status !== 'available';
          const selected = item.id === activeItemId;
          return (
            <Pressable
              key={item.id}
              disabled={disabled}
              style={({ hovered }) => [
                collapsed ? styles.railItem : styles.primaryRow,
                selected && styles.rowActive,
                hovered && !disabled && styles.rowHover,
                disabled && styles.rowDisabled,
              ]}
              onPress={() => openItem(item)}
              accessibilityRole="menuitem"
              accessibilityState={{ selected, disabled }}
              accessibilityLabel={item.label}>
              <Icon name={item.icon} size={18} color={disabled ? MUTED_DISABLED : SECONDARY_TEXT} />
              {collapsed ? null : (
                <Text style={[styles.primaryText, disabled && styles.textDisabled]} numberOfLines={1}>
                  {item.label}
                </Text>
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Bottom Utility Section */}
      <View style={styles.divider} />
      <Pressable
        style={({ hovered }) => [
          collapsed ? styles.railItem : styles.primaryRow,
          hovered && styles.rowHover,
        ]}
        onPress={() => router.push('/command/ops' as never)}
        accessibilityRole="link"
        accessibilityLabel={healthLabel}>
        <Icon name="pulse" size={18} color={SECONDARY_TEXT} />
        {collapsed ? null : (
          <>
            <Text style={styles.primaryText} numberOfLines={1}>
              System Health
            </Text>
            <View style={[styles.healthDot, { backgroundColor: healthDotColor }]} />
          </>
        )}
      </Pressable>

      {visible.utilityItems.map((item) => {
        const disabled = item.status !== 'available';
        return (
          <Pressable
            key={item.id}
            disabled={disabled}
            style={({ hovered }) => [
              collapsed ? styles.railItem : styles.primaryRow,
              hovered && !disabled && styles.rowHover,
              disabled && styles.rowDisabled,
            ]}
            onPress={() => openItem(item)}
            accessibilityRole="menuitem"
            accessibilityState={{ disabled }}
            accessibilityLabel={disabled && item.unavailableReason ? `${item.label}. ${item.unavailableReason}` : item.label}>
            <Icon name={item.icon} size={18} color={disabled ? MUTED_DISABLED : SECONDARY_TEXT} />
            {collapsed ? null : (
              <Text style={[styles.primaryText, disabled && styles.textDisabled]} numberOfLines={1}>
                {item.label}
              </Text>
            )}
          </Pressable>
        );
      })}

      {/* Compact Platform Status Footer (consistent across Command & Finance) */}
      {collapsed ? null : (
        footer ?? (
          <Pressable
            style={({ hovered }) => [styles.statusCard, hovered && styles.rowHover]}
            onPress={() => router.push('/command/ops' as never)}
            accessibilityRole="link"
            accessibilityLabel="Platform Status: view live service telemetry in System Operations">
            <View style={[styles.statusIcon, { backgroundColor: effectiveHealth === 'degraded' ? Maple.error : ACTIVE_BG }]}>
              <Icon name="pulse" size={14} color={WHITE} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.statusTitle} numberOfLines={1}>Platform Status</Text>
              <Text style={styles.statusBody} numberOfLines={1}>
                {liveHealth?.summary
                  ? liveHealth.summary
                  : effectiveHealth === 'healthy'
                    ? 'All systems operational'
                    : effectiveHealth === 'degraded'
                      ? 'Active incident detected'
                      : 'View live ops telemetry'}
              </Text>
            </View>
          </Pressable>
        )
      )}

      {/* Collapsed Rail Flyout Menu */}
      {flyoutEntry ? (
        <CollapsedFlyout entry={flyoutEntry} activeItemId={activeItemId} design={DESIGN_DATA} liveBadges={liveBadges} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  side: {
    position: 'relative',
    width: EXPANDED_WIDTH,
    paddingTop: 12,
    paddingHorizontal: 12,
    paddingBottom: 14,
    backgroundColor: SIDEBAR_BG,
    zIndex: 45,
  },
  sideCollapsed: {
    width: COLLAPSED_WIDTH,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  logoRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    gap: 6,
  },
  logoRowCollapsed: {
    flexDirection: 'column',
    gap: 8,
    paddingHorizontal: 0,
  },
  logoLink: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  collapsedMark: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: ACTIVE_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leaf: { width: 34, height: 34 },
  collapseBtn: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: 1,
    marginVertical: 10,
    backgroundColor: Overlay.whiteA12,
  },
  scroll: { flex: 1, width: '100%' },
  scrollContent: { paddingBottom: 8, gap: 2 },
  sectionBlock: { gap: 2, marginBottom: 6 },
  groupBlock: { marginTop: 4 },
  primaryRow: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  railItem: {
    position: 'relative',
    width: 44,
    height: 40,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 2,
    alignSelf: 'center',
  },
  parentActiveRow: {
    backgroundColor: Overlay.whiteA7,
  },
  rowActive: {
    backgroundColor: ACTIVE_BG,
  },
  rowHover: {
    backgroundColor: Overlay.whiteA10,
  },
  rowDisabled: {
    opacity: 0.65,
  },
  activeBar: {
    position: 'absolute',
    left: 0,
    top: 7,
    bottom: 7,
    width: 3,
    borderRadius: 2,
    backgroundColor: ACCENT_BAR,
  },
  primaryText: {
    flex: 1,
    minWidth: 0,
    // 13 so the longest group names (People & Admissions, Learning & Academic) fit the 232px sidebar whole.
    fontSize: 13,
    fontWeight: '500',
    color: SECONDARY_TEXT,
  },
  parentActiveText: {
    color: WHITE,
    fontWeight: '600',
  },
  rowTextActive: {
    color: WHITE,
    fontWeight: '700',
  },
  textDisabled: {
    color: MUTED_DISABLED,
  },
  childrenWrap: {
    marginTop: 2,
    paddingLeft: 8,
    gap: 1,
  },
  subsectionBlock: {
    marginTop: 6,
    gap: 1,
  },
  subsectionHeading: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: Overlay.tintC9D4E2A62,
  },
  child: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 35,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  childIndentDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: SECONDARY_TEXT,
    opacity: 0.6,
  },
  childText: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: '400',
    color: SECONDARY_TEXT,
  },
  count: {
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
    backgroundColor: Overlay.whiteA18,
    alignItems: 'center',
  },
  countActive: { backgroundColor: WHITE },
  countText: { fontSize: 11, fontWeight: '700', color: WHITE },
  countTextActive: { color: NAVY },
  healthDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: Overlay.whiteA7,
    borderWidth: 1,
    borderColor: Overlay.whiteA10,
  },
  statusIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusTitle: { fontSize: 12.5, fontWeight: '700', color: WHITE },
  statusBody: { marginTop: 1, fontSize: 11, color: SECONDARY_TEXT },
  flyout: {
    position: 'absolute',
    left: COLLAPSED_WIDTH + 6,
    top: 72,
    width: 236,
    maxHeight: 460,
    borderRadius: 10,
    padding: 10,
    backgroundColor: SIDEBAR_BG,
    borderWidth: 1,
    borderColor: Overlay.whiteA18,
    zIndex: 80,
  },
  flyoutHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingBottom: 8,
    marginBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: Overlay.whiteA12,
  },
  flyoutTitle: { fontSize: 13.5, fontWeight: '700', color: WHITE },
  flyoutScroll: { maxHeight: 390 },
});
