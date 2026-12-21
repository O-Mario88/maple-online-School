/**
 * Unified light Institution Admin sidebar shared across every School Admin, Academics,
 * and School Accounting desktop page.
 *
 * Preserves the light institutional identity:
 * - White background, Maple navy main text, approved slate secondary text, Maple soft blue
 *   active background, Maple Blue active text, and a 3px Maple Blue left active indicator bar.
 * - Expanded width: 232px; collapsed compact rail: 70px with flyout menu & Escape dismissal.
 * - Independent group expand/collapse (never redirects when clicking a group header).
 * - Optional contextual `footer` slot (preserves the Academic Setup progress card on Academics).
 */
import { usePathname } from 'expo-router';
import { type ComponentRef, type ReactNode, useEffect, useMemo, useRef } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { MapleLogo } from '@/components/brand/MapleLogo';
import { Icon } from '@/components/icon';
import { Maple } from '@/constants/maple';
import { BLUE, BODY, LINE, MUTED, NAVY, WHITE } from '@/features/portal/tokens';
import { useCanOpen, useOptionalCanOpen } from '@/lib/access/use-role';
import { openMenuPage } from '@/lib/menu-nav';
import { fetchSidebarNavigation } from '@/lib/navigation-prefs-api';

import { buildVisibleSchoolNav, resolveActiveSchoolItem } from './school-navigation';
import {
  ensureSchoolGroupExpanded,
  hydrateSchoolNavState,
  setSchoolActiveFlyout,
  setSchoolSidebarScrollOffset,
  toggleSchoolGroup,
  toggleSchoolSidebarCollapsed,
  useSchoolNavState,
} from './school-navigation-state';
import type { SchoolNavItem, VisibleSchoolGroup } from './school-navigation-types';

const EXPANDED_WIDTH = 232;
const COLLAPSED_WIDTH = 70;
const useSafeCanOpen = typeof useOptionalCanOpen === 'function' ? useOptionalCanOpen : useCanOpen;

export interface UnifiedSchoolSidebarProps {
  /** Fallback active label for tests / design frames without router pathname. */
  fallbackActive?: string;
  /** Fallback sub-item label (e.g. Chart of Accounts / Journal Entries). */
  fallbackSub?: string;
  /** Optional header slot when rendered full-height (e.g. AcademicsFrame shows logo inside sidebar). */
  showBrandHeader?: boolean;
  /** Optional contextual footer module (e.g. Academic Setup progress card). */
  footer?: ReactNode;
  /** Show unavailable planned destinations as disabled items (defaults to false in production). */
  showUnavailable?: boolean;
}

function openSchoolItem(item: SchoolNavItem) {
  if (item.status !== 'available') return;
  setSchoolActiveFlyout(null);
  openMenuPage(item.href as never);
}

function SchoolChildRow({ item, selected }: { item: SchoolNavItem; selected: boolean }) {
  const disabled = item.status !== 'available';
  return (
    <Pressable
      disabled={disabled}
      style={({ hovered }) => [
        styles.child,
        selected && styles.rowActive,
        hovered && !selected && !disabled && styles.rowHover,
        disabled && styles.rowDisabled,
      ]}
      onPress={() => openSchoolItem(item)}
      accessibilityRole="menuitem"
      accessibilityState={{ selected, disabled }}
      aria-current={selected ? 'page' : undefined}
      accessibilityLabel={disabled && item.unavailableReason ? `${item.label}. ${item.unavailableReason}` : item.label}>
      {selected ? <View style={styles.activeBar} /> : null}
      <Icon name={item.icon} size={16} color={selected ? BLUE : disabled ? MUTED : BODY} />
      <Text
        style={[
          styles.childText,
          selected && styles.rowTextActive,
          disabled && styles.textDisabled,
        ]}
        numberOfLines={1}>
        {item.label}
      </Text>
    </Pressable>
  );
}

function SchoolExpandedGroup({
  entry,
  activeItemId,
  activeGroupId,
  expanded,
}: {
  entry: VisibleSchoolGroup;
  activeItemId?: string;
  activeGroupId?: string;
  expanded: boolean;
}) {
  const { group, items } = entry;
  const parentActive = activeGroupId === group.id;

  return (
    <View style={styles.groupBlock}>
      <Pressable
        style={({ hovered }) => [
          styles.primaryRow,
          parentActive && styles.parentActiveRow,
          hovered && styles.rowHover,
        ]}
        onPress={() => toggleSchoolGroup(group.id)}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${group.label} navigation group`}>
        <Icon name={group.icon} size={18} color={parentActive ? BLUE : BODY} />
        <Text style={[styles.primaryText, parentActive && styles.parentActiveText]} numberOfLines={1}>
          {group.label}
        </Text>
        <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={14} color={parentActive ? BLUE : MUTED} />
      </Pressable>

      {expanded ? (
        <View style={styles.childrenWrap} role="menu" aria-label={`${group.label} pages`}>
          {items.map((item) => (
            <SchoolChildRow key={item.id} item={item} selected={item.id === activeItemId} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function SchoolCollapsedFlyout({
  entry,
  activeItemId,
}: {
  entry: VisibleSchoolGroup;
  activeItemId?: string;
}) {
  return (
    <View style={styles.flyout} accessibilityRole="menu" accessibilityLabel={`${entry.group.label} menu`}>
      <View style={styles.flyoutHead}>
        <Text style={styles.flyoutTitle}>{entry.group.label}</Text>
        <Pressable
          onPress={() => setSchoolActiveFlyout(null)}
          accessibilityRole="button"
          accessibilityLabel="Close submenu"
          hitSlop={8}>
          <Icon name="close" size={14} color={BODY} />
        </Pressable>
      </View>
      <ScrollView style={styles.flyoutScroll} showsVerticalScrollIndicator={false}>
        {entry.items.map((item) => (
          <SchoolChildRow key={item.id} item={item} selected={item.id === activeItemId} />
        ))}
      </ScrollView>
    </View>
  );
}

export function UnifiedSchoolSidebar({
  fallbackActive,
  fallbackSub,
  showBrandHeader = false,
  footer,
  showUnavailable = false,
}: UnifiedSchoolSidebarProps) {
  const pathname = usePathname();
  const may = useSafeCanOpen();
  const navState = useSchoolNavState();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const restoredScroll = useRef(false);

  const visible = useMemo(
    () => buildVisibleSchoolNav({ showUnavailable, may: may ?? undefined }),
    [may, showUnavailable],
  );

  const activeMatch = useMemo(
    () => resolveActiveSchoolItem(pathname, fallbackActive, fallbackSub),
    [pathname, fallbackActive, fallbackSub],
  );

  // Hydrate persisted sidebar preferences from PostgreSQL via the Go API in live builds.
  useEffect(() => {
    let active = true;
    void fetchSidebarNavigation('school').then((payload) => {
      if (!active || !payload) return;
      hydrateSchoolNavState(payload.collapsed, payload.expanded_groups);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (activeMatch?.groupId) {
      ensureSchoolGroupExpanded(activeMatch.groupId);
    }
  }, [activeMatch?.groupId]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !navState.activeFlyoutGroup) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSchoolActiveFlyout(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navState.activeFlyoutGroup]);

  useEffect(() => {
    if (!restoredScroll.current && navState.scrollOffset > 0) {
      restoredScroll.current = true;
      scrollRef.current?.scrollTo({ y: navState.scrollOffset, animated: false });
    }
  }, [navState.scrollOffset]);

  const collapsed = navState.collapsed;
  const activeItemId = activeMatch?.item.id;
  const activeGroupId = activeMatch?.groupId;

  const flyoutEntry =
    collapsed && navState.activeFlyoutGroup
      ? visible.groups.find((g) => g.group.id === navState.activeFlyoutGroup) ?? null
      : null;

  return (
    <View
      style={[styles.side, collapsed && styles.sideCollapsed]}
      role="navigation"
      accessibilityLabel="Institution Admin Navigation">
      {/* Header / Compact Collapse Toggle */}
      <View style={[styles.headerRow, collapsed && styles.headerRowCollapsed]}>
        {showBrandHeader ? (
          <Pressable
            style={styles.brandLink}
            onPress={() => openMenuPage('/' as never)}
            accessibilityRole="link"
            accessibilityLabel={collapsed ? 'Maple Online School Dashboard' : undefined}>
            {collapsed ? (
              <Icon name="school" size={22} color={BLUE} />
            ) : (
              <View style={styles.brandStack}>
                <MapleLogo size={30} />
                <Text style={styles.brandSub}>School Management</Text>
              </View>
            )}
          </Pressable>
        ) : collapsed ? null : (
          <Text style={styles.sectionLabel}>SCHOOL MANAGEMENT</Text>
        )}
        <Pressable
          style={({ hovered }) => [styles.collapseBtn, hovered && styles.rowHover]}
          onPress={toggleSchoolSidebarCollapsed}
          accessibilityRole="button"
          accessibilityLabel={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          accessibilityState={{ expanded: !collapsed }}
          hitSlop={6}>
          <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} size={15} color={BODY} />
        </Pressable>
      </View>

      <View style={styles.divider} />

      {/* Scrollable Unified Navigation Tree */}
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={100}
        onScroll={(e) => setSchoolSidebarScrollOffset(e.nativeEvent.contentOffset.y)}>
        {/* Top-level primary items (Dashboard) */}
        <View style={styles.topSection} role="menu">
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
                onPress={() => openSchoolItem(item)}
                accessibilityRole="menuitem"
                accessibilityState={{ selected }}
                aria-current={selected ? 'page' : undefined}
                accessibilityLabel={item.label}>
                {selected ? <View style={styles.activeBar} /> : null}
                <Icon name={item.icon} size={18} color={selected ? BLUE : BODY} />
                {collapsed ? null : (
                  <Text style={[styles.primaryText, selected && styles.rowTextActive]} numberOfLines={1}>
                    {item.label}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>

        {/* Expandable groups */}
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
                onPress={() => setSchoolActiveFlyout(flyoutOpen ? null : entry.group.id)}
                accessibilityRole="button"
                accessibilityState={{ expanded: flyoutOpen }}
                accessibilityLabel={entry.group.label}>
                {parentActive ? <View style={styles.activeBar} /> : null}
                <Icon name={entry.group.icon} size={18} color={parentActive ? BLUE : BODY} />
              </Pressable>
            );
          }

          return (
            <SchoolExpandedGroup
              key={entry.group.id}
              entry={entry}
              activeItemId={activeItemId}
              activeGroupId={activeGroupId}
              expanded={Boolean(navState.expandedGroups[entry.group.id])}
            />
          );
        })}

        {/* Standalone primary items (Messages) */}
        {visible.standaloneItems.length > 0 ? <View style={styles.divider} /> : null}
        <View role="menu">
          {visible.standaloneItems.map((item) => {
            const selected = item.id === activeItemId;
            return (
              <Pressable
                key={item.id}
                style={({ hovered }) => [
                  collapsed ? styles.railItem : styles.primaryRow,
                  selected && styles.rowActive,
                  hovered && !selected && styles.rowHover,
                ]}
                onPress={() => openSchoolItem(item)}
                accessibilityRole="menuitem"
                accessibilityState={{ selected }}
                aria-current={selected ? 'page' : undefined}
                accessibilityLabel={item.label}>
                {selected ? <View style={styles.activeBar} /> : null}
                <Icon name={item.icon} size={18} color={selected ? BLUE : BODY} />
                {collapsed ? null : (
                  <Text style={[styles.primaryText, selected && styles.rowTextActive]} numberOfLines={1}>
                    {item.label}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {/* Optional contextual footer (e.g. Academic Setup progress card on Academics) */}
      {!collapsed && footer ? <View style={styles.footerSlot}>{footer}</View> : null}

      {/* Collapsed rail flyout */}
      {flyoutEntry ? <SchoolCollapsedFlyout entry={flyoutEntry} activeItemId={activeItemId} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  side: {
    position: 'relative',
    width: EXPANDED_WIDTH,
    paddingTop: 12,
    paddingHorizontal: 12,
    paddingBottom: 16,
    backgroundColor: WHITE,
    borderRightWidth: 1,
    borderColor: LINE,
    zIndex: 45,
  },
  sideCollapsed: {
    width: COLLAPSED_WIDTH,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  headerRow: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    gap: 6,
  },
  headerRowCollapsed: {
    flexDirection: 'column',
    gap: 8,
    paddingHorizontal: 0,
  },
  brandLink: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  brandStack: { gap: 2 },
  brandSub: { fontSize: 11.5, fontWeight: '600', color: BODY },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    color: MUTED,
  },
  collapseBtn: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: 1,
    marginVertical: 8,
    backgroundColor: LINE,
  },
  scroll: { flex: 1, width: '100%' },
  scrollContent: { paddingBottom: 10, gap: 2 },
  topSection: { gap: 2, marginBottom: 4 },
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
    backgroundColor: Maple.blueSoft,
  },
  rowActive: {
    backgroundColor: Maple.blueSoft,
  },
  rowHover: {
    backgroundColor: Maple.blueSoft,
  },
  rowDisabled: {
    opacity: 0.55,
  },
  activeBar: {
    position: 'absolute',
    left: 0,
    top: 7,
    bottom: 7,
    width: 3,
    borderRadius: 2,
    backgroundColor: BLUE,
  },
  primaryText: {
    flex: 1,
    minWidth: 0,
    // 13 so the longest group names (People & Admissions, Learning & Academic) fit the 232px sidebar whole.
    fontSize: 13,
    fontWeight: '500',
    color: NAVY,
  },
  parentActiveText: {
    color: BLUE,
    fontWeight: '700',
  },
  rowTextActive: {
    color: BLUE,
    fontWeight: '700',
  },
  textDisabled: {
    color: MUTED,
  },
  childrenWrap: {
    marginTop: 2,
    paddingLeft: 10,
    gap: 1,
  },
  child: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    height: 35,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  childText: {
    flex: 1,
    minWidth: 0,
    fontSize: 13.5,
    fontWeight: '400',
    color: BODY,
  },
  footerSlot: {
    marginTop: 12,
  },
  flyout: {
    position: 'absolute',
    left: COLLAPSED_WIDTH + 6,
    top: 56,
    width: 228,
    maxHeight: 420,
    borderRadius: 10,
    padding: 10,
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: LINE,
    zIndex: 80,
  },
  flyoutHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingBottom: 8,
    marginBottom: 4,
    borderBottomWidth: 1,
    borderColor: LINE,
  },
  flyoutTitle: { fontSize: 13.5, fontWeight: '700', color: NAVY },
  flyoutScroll: { maxHeight: 350 },
});
