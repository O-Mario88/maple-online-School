import { type Href, usePathname } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Icon } from '@/components/icon';
import type { IconName } from '@/lib/icons';
import { openMenuPage } from '@/lib/menu-nav';
import { fitPhoneTabs, hiddenInWorkspace, phoneTabSlots } from '@/lib/navigation';
import { useChosenWorkspace, useOptionalPortalMenu, useTeacherWorkspaces } from '@/components/shell/use-teacher-menu';
import { workspaceCapabilities } from '@/lib/teacher-workspace';

import { BLUE, CANVAS, MUTED } from './TeacherParts';
import { FloatingTabBar } from '@/components/shell/FloatingTabBar';

export const TEACHER_PHONE_TABS: readonly { label: string; icon: IconName; href: Href }[] = [
  { label: 'Home', icon: 'home', href: '/' },
  { label: 'Classes', icon: 'book', href: '/teach/class-spaces' },
  { label: 'Students', icon: 'people', href: '/teach/learners' as Href },
  { label: 'Assignments', icon: 'clipboard', href: '/teach/assignments' as Href },
  { label: 'More', icon: 'more', href: '/more' },
];

const STUDIO: (typeof TEACHER_PHONE_TABS)[number] = { label: 'Studio', icon: 'sparkle', href: '/teach/studio' };
const CALENDAR: (typeof TEACHER_PHONE_TABS)[number] = { label: 'Calendar', icon: 'calendar', href: '/teach/calendar' };

/** The teacher references' white phone tab bar; in the studio, course builder and calendar the fourth tab matches those references. */
export function TeacherTabBar() {
  const path = usePathname();
  const studio = path === '/teach/studio' || path === '/teach/course-editor';
  const calendar = path === '/teach/calendar' || path === '/teach/new-session';
  const designed = studio
    ? TEACHER_PHONE_TABS.map((t, i) => (i === 3 ? STUDIO : t))
    : calendar
      ? TEACHER_PHONE_TABS.map((t, i) => (i === 3 ? CALENDAR : t))
      : TEACHER_PHONE_TABS;
  // Fitted to the phone: fewer tabs on a small one, more of the teacher's menu (as their workspace and school role
  // capabilities allow) on a wide one. Designed tabs the school role can't use drop out so allowed pages backfill them.
  const { width } = useWindowDimensions();
  const workspace = useChosenWorkspace();
  const caps = workspaceCapabilities(useTeacherWorkspaces(true), workspace);
  const allowedDesigned = useMemo(
    () => designed.filter((t) => t.href === '/more' || !hiddenInWorkspace(String(t.href), workspace, caps)),
    [designed, workspace, caps],
  );
  const menu = useOptionalPortalMenu('teacher');
  const tabs = useMemo(
    () => fitPhoneTabs(allowedDesigned, phoneTabSlots(width), menu.map((i) => ({ label: i.short ?? i.label, icon: i.icon, href: i.href as Href }))),
    [allowedDesigned, width, menu],
  );
  return (
    <FloatingTabBar canvas={CANVAS}>
      {tabs.map((t) => {
        const on =
          t.href === path ||
          (t === STUDIO && studio) ||
          (t === CALENDAR && calendar) ||
          (t.label === 'Classes' && (path.startsWith('/teach/attendance') || path === '/learn/live')) ||
          (t.label === 'Assignments' && (path.startsWith('/teach/assignments') || path.startsWith('/teach/grading')));
        const color = on ? BLUE : MUTED;
        return (
          <Pressable key={String(t.href)} style={styles.tab} onPress={() => openMenuPage(t.href)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
            <Icon name={t.icon} size={22} color={color} />
            <Text style={[styles.label, { color }, on && styles.labelOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
              {t.label}
            </Text>
          </Pressable>
        );
      })}
    </FloatingTabBar>
  );
}

const styles = StyleSheet.create({
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 48 },
  label: { fontSize: 11 },
  labelOn: { fontWeight: '600' },
});
