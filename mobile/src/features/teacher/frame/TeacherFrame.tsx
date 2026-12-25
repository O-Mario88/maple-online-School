import { type Href, router } from 'expo-router';
import { type ReactNode, useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import type { IconName } from '@/lib/icons';
import { useClasses } from '@/lib/school/queries';
import type { TeacherDest } from '@/lib/teacher-home';
import { openMenuPage } from '@/lib/menu-nav';
import { hiddenInWorkspace } from '@/lib/navigation';
import { analyticsTarget, workspaceCapabilities } from '@/lib/teacher-workspace';
import { useChosenWorkspace, useTeacherWorkspaces } from '@/components/shell/use-teacher-menu';

import { BLUE, INK, LINE, RED } from './TeacherParts';
import { Maple } from '@/constants/maple';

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

/** Who the frame shows in its header: name, photo, unread alerts and mode (as the reference prints it). */
export interface TeacherMe {
  name: string;
  /** Their picture: the sample's in design builds, their account photo in real ones; without one the chip shows their initials. */
  avatar?: number | { uri: string };
  notifications: number;
  mode: string;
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

const styles = StyleSheet.create({
  flex: { flex: 1 },
  badgeText: { fontSize: 10, fontWeight: '700', color: Maple.surface },
  side: { width: 175, paddingVertical: 14, paddingHorizontal: 10, borderRadius: 16, backgroundColor: Maple.surface, borderWidth: 1, borderColor: LINE },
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
});
