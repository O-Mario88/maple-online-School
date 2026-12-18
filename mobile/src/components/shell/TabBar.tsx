import { type Href, usePathname } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions } from 'react-native';

import { Icon } from '@/components/icon';
import { Spacing, type Theme, Type } from '@/constants/theme';
import { useStyles } from '@/hooks/use-styles';
import { activeKey, phoneTabSlots, tabBar } from '@/lib/navigation';
import { usePortal } from '@/lib/portal-context';
import { openMenuPage } from '@/lib/menu-nav';

import { FloatingTabBar } from './FloatingTabBar';
import { usePortalMenu } from './use-teacher-menu';
import { NavDrawer } from './LearnerChrome';

/** The phone menu along the bottom: as many sections as the phone's width holds (phoneTabSlots), then More. */
export function TabBar() {
  const { theme, styles } = useStyles(makeStyles);
  const pathname = usePathname();
  const { portal } = usePortal();
  const all = usePortalMenu(portal);
  const { width } = useWindowDimensions();
  const { tabs, more } = tabBar(all, phoneTabSlots(width));
  const active = activeKey(all, pathname);
  const items = more ? [...tabs, { key: 'more', label: 'More', href: '/more', icon: 'more' as const }] : tabs;
  const moreActive = more && (pathname === '/more' || (active != null && !tabs.some((t) => t.key === active)));
  // More opens the whole menu as a drawer (the /more page stays for old links).
  const [drawer, setDrawer] = useState(false);

  return (
    <>
      <FloatingTabBar canvas={theme.background}>
        {items.map((item) => {
          const selected = item.key === 'more' ? moreActive : item.key === active;
          const color = selected ? theme.accentText : theme.textMuted;
          return (
            <Pressable
              key={item.key}
              onPress={() => (item.key === 'more' ? setDrawer(true) : openMenuPage(item.href as Href))}
              style={styles.tab}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              // The name it's read by is the label it shows (WCAG 2.5.3).
              accessibilityLabel={item.short ?? item.label}>
              <Icon name={item.icon} size={22} color={color} />
              <Text style={[styles.label, { color }, selected && styles.labelOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                {item.short ?? item.label}
              </Text>
            </Pressable>
          );
        })}
      </FloatingTabBar>
      <NavDrawer open={drawer} onClose={() => setDrawer(false)} />
    </>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.one, minHeight: 48 },
    // 11px so "Assignments" fits a fifth of a 375px phone; iOS and Android may shrink it a little more.
    label: { ...Type.caption, fontSize: 11, color: t.textMuted },
    labelOn: { fontWeight: '600' },
  });
}
