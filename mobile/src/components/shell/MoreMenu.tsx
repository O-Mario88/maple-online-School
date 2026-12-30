import { type Href, router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ModeButton, Screen } from '@/components/ui';
import { Radius, Spacing, type Theme, Type } from '@/constants/theme';
import { useStyles } from '@/hooks/use-styles';
import { useAuth, useOptionalMe } from '@/lib/auth/auth-context';
import type { IconName } from '@/lib/icons';

export interface MoreRow {
  key: string;
  label: string;
  icon: IconName;
  href: string;
}

export interface MoreSection {
  /** The small heading over the card; the first, ungrouped card has none. */
  title?: string;
  rows: readonly MoreRow[];
}

interface MoreMenuProps {
  /** The account's role as the card under the name shows it, e.g. "Learner". */
  role: string;
  sections: readonly MoreSection[];
  /** The path the person is on, so its row reads as the current one. */
  path: string;
  /** Anything that belongs after the menu, before Sign out (signing in on a computer). */
  footer?: ReactNode;
}

const pathOf = (href: string) => href.split('?')[0];

/** The row whose page the path is on: the longest href the path starts with ("/" only when it is the path). */
export function activeHrefFor(sections: readonly MoreSection[], path: string): string | undefined {
  let best: string | undefined;
  for (const { rows } of sections) {
    for (const { href } of rows) {
      const base = pathOf(href);
      const on = base === '/' ? path === '/' : path === base || path.startsWith(`${base}/`);
      if (on && (!best || base.length > best.length)) best = base;
    }
  }
  return best;
}

/**
 * The phone More page (Edwin, 30 Dec 2026): the person's card, then every page of their menu in white cards, the
 * ungrouped pages first and each group open under its small heading, then Sign out. Every portal draws it the same way.
 */
export function MoreMenu({ role, sections, path, footer }: MoreMenuProps) {
  const { styles, theme } = useStyles(makeStyles);
  const me = useOptionalMe();
  const { signOut } = useAuth();
  const active = activeHrefFor(sections, path);
  const line = me?.email ? `${role} · ${me.email}` : role;
  return (
    <Screen>
      <View style={styles.account}>
        {me?.full_name ? (
          <Text style={styles.name} numberOfLines={1}>
            {me.full_name}
          </Text>
        ) : null}
        <Text style={styles.line} numberOfLines={2}>
          {line}
        </Text>
        <View style={styles.mode}>
          <ModeButton />
        </View>
      </View>
      {/* The menu is the page's navigation landmark (audit D-41). */}
      <View role="navigation" accessibilityLabel="More" style={styles.menu}>
        {sections.map((section, i) =>
          section.rows.length ? (
            <View key={section.title ?? `section-${i}`} style={styles.section}>
              {section.title ? (
                <Text style={styles.heading} accessibilityRole="header">
                  {section.title}
                </Text>
              ) : null}
              <View style={styles.card}>
                {section.rows.map((row, r) => (
                  <MenuRow key={row.key} row={row} first={r === 0} on={pathOf(row.href) === active} styles={styles} theme={theme} />
                ))}
              </View>
            </View>
          ) : null,
        )}
      </View>
      {/* Its own box, so a card that grows to fill its row keeps to its height on a tall screen. */}
      {footer ? <View>{footer}</View> : null}
      <Pressable
        onPress={signOut}
        accessibilityRole="button"
        accessibilityLabel="Sign out"
        style={({ pressed, hovered }) => [styles.signOut, (pressed || hovered) && styles.signOutPressed]}>
        <Icon name="logout" size={20} color={theme.danger} />
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
    </Screen>
  );
}

interface MenuRowProps {
  row: MoreRow;
  first: boolean;
  on: boolean;
  styles: ReturnType<typeof makeStyles>;
  theme: Theme;
}

function MenuRow({ row, first, on, styles, theme }: MenuRowProps) {
  return (
    <Pressable
      onPress={() => router.navigate(row.href as Href)}
      accessibilityRole="link"
      accessibilityLabel={row.label}
      accessibilityState={{ selected: on }}
      style={({ pressed, hovered }) => [styles.row, !first && styles.rowLine, (pressed || hovered) && styles.rowPressed]}>
      <Icon name={row.icon} size={20} color={on ? theme.accent : theme.textSecondary} />
      <Text style={[styles.label, on && styles.labelOn]} numberOfLines={1}>
        {row.label}
      </Text>
      <Icon name="chevronRight" size={18} color={theme.textSecondary} />
    </Pressable>
  );
}

function makeStyles(t: Theme) {
  const card = {
    backgroundColor: t.backgroundElement,
    borderRadius: Radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: t.border,
  } as const;
  return StyleSheet.create({
    account: { ...card, paddingHorizontal: Spacing.three + 2, paddingVertical: Spacing.three + 2, gap: Spacing.one },
    name: { ...Type.heading, color: t.text },
    line: { ...Type.small, color: t.textSecondary },
    mode: { flexDirection: 'row', marginTop: Spacing.two },
    menu: { gap: Spacing.three },
    section: { gap: Spacing.two },
    heading: { ...Type.overline, color: t.textSecondary, paddingHorizontal: Spacing.one },
    card: { ...card, overflow: 'hidden' },
    row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 56, paddingHorizontal: Spacing.three + 2 },
    rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border },
    rowPressed: { backgroundColor: t.backgroundSelected },
    label: { ...Type.bodyStrong, color: t.text, flex: 1 },
    labelOn: { color: t.accentText },
    signOut: {
      ...card,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.two,
      minHeight: 56,
      borderWidth: 1,
      borderColor: t.borderStrong,
    },
    signOutPressed: { backgroundColor: t.dangerSoft },
    signOutText: { ...Type.bodyStrong, color: t.danger },
  });
}
