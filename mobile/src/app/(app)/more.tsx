import { type Href, router, usePathname } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Icon } from '@/components/icon';
import { useOptionalPortalMenu } from '@/components/shell/use-teacher-menu';
import { Badge, Banner, Body, Button, Card, ErrorText, Field, Row, Screen } from '@/components/ui';
import { Spacing, type Theme, Type } from '@/constants/theme';
import { typedCode, useApproveCode } from '@/features/auth/quick/quick-api';
import {
  buildVisibleCommandNav,
  resolveActiveCommandItem,
} from '@/features/command/navigation/command-navigation';
import {
  toggleCommandGroup,
  useCommandNavState,
} from '@/features/command/navigation/command-navigation-state';
import {
  buildVisibleSchoolNav,
  resolveActiveSchoolItem,
} from '@/features/school/navigation/school-navigation';
import {
  toggleSchoolGroup,
  useSchoolNavState,
} from '@/features/school/navigation/school-navigation-state';
import { useStyles } from '@/hooks/use-styles';
import { useOptionalCanOpen } from '@/lib/access/use-role';
import { DESIGN_DATA } from '@/lib/mock';
import { PORTAL_LABELS, phoneTabSlots, tabBar } from '@/lib/navigation';
import { usePortal } from '@/lib/portal-context';

/** A signed-in phone signs a shared computer in: it types the code the computer shows (/qr-sign-in). */
function SignInAComputer() {
  const approve = useApproveCode();
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const send = async () => {
    const shown = typedCode(code);
    if (!shown) return setProblem('The code is MPL- and four letters or numbers, as the computer shows it.');
    setProblem(null);
    const sent = await approve.submit(shown);
    if (sent.status === 'failed') setProblem(sent.error.message);
    if (sent.status === 'done') {
      setDone(true);
      setCode('');
    }
  };
  return (
    <Card title="Sign in on a computer" subtitle="On a shared computer, open Maple and choose “Sign in with your phone”" icon="qr">
      {done ? <Banner tone="good" title="The computer is signing in as you" body="Sign out on it when you finish, so the next person can’t use your account." /> : null}
      <Field label="Code on the computer" placeholder="MPL-XXXX" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={9} />
      <ErrorText message={problem} />
      <Body muted>Only type a code shown on a computer in front of you: it signs that computer in as you.</Body>
      <Button label="Sign the computer in" icon="check" onPress={send} busy={approve.busy} />
    </Card>
  );
}

/** Grouped, expandable Platform Admin menu for mobile & tablet drawer, consuming the single authoritative registry. */
function CommandAdminMoreMenu() {
  const { styles, theme } = useStyles(makeStyles);
  const pathname = usePathname();
  const may = useOptionalCanOpen();
  const navState = useCommandNavState();
  const visible = useMemo(
    () => buildVisibleCommandNav({ design: DESIGN_DATA, showUnavailable: false, may: may ?? undefined }),
    [may],
  );
  const active = useMemo(() => resolveActiveCommandItem(pathname), [pathname]);

  return (
    <Screen title="Administration Menu" subtitle="Maple Command & Platform Finance">
      <Card>
        {visible.topItems.map((item) => (
          <Row
            key={item.id}
            icon={item.icon}
            title={item.label}
            badge={active?.item.id === item.id ? <Badge label="Active" tone="accent" /> : undefined}
            onPress={() => router.navigate(item.href as Href)}
          />
        ))}
      </Card>
      {visible.groups.map((entry) => {
        const expanded = Boolean(navState.expandedGroups[entry.group.id]) || active?.groupId === entry.group.id;
        return (
          <Card key={entry.group.id}>
            <Pressable
              style={styles.groupHead}
              onPress={() => toggleCommandGroup(entry.group.id)}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              accessibilityLabel={`${entry.group.label} group`}>
              <Icon name={entry.group.icon} size={18} color={theme.accentText} />
              <Text style={styles.groupTitle}>{entry.group.label}</Text>
              <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={16} color={theme.textSecondary} />
            </Pressable>
            {expanded ? (
              <View style={styles.groupBody}>
                {entry.subsections
                  ? entry.subsections.map((sub) => (
                      <View key={sub.subsection.id} style={styles.subWrap}>
                        <Text style={styles.subHead}>{sub.subsection.label}</Text>
                        {sub.items.map((item) => (
                          <Row
                            key={item.id}
                            icon={item.icon}
                            title={item.label}
                            badge={active?.item.id === item.id ? <Badge label="Active" tone="accent" /> : undefined}
                            onPress={() => router.navigate(item.href as Href)}
                          />
                        ))}
                      </View>
                    ))
                  : entry.items.map((item) => (
                      <Row
                        key={item.id}
                        icon={item.icon}
                        title={item.label}
                        badge={active?.item.id === item.id ? <Badge label="Active" tone="accent" /> : undefined}
                        onPress={() => router.navigate(item.href as Href)}
                      />
                    ))}
              </View>
            ) : null}
          </Card>
        );
      })}
      {DESIGN_DATA ? null : <SignInAComputer />}
    </Screen>
  );
}

/** Grouped, expandable Institution Admin menu for mobile & tablet, consuming the single authoritative school registry. */
function SchoolAdminMoreMenu() {
  const { styles, theme } = useStyles(makeStyles);
  const pathname = usePathname();
  const may = useOptionalCanOpen();
  const navState = useSchoolNavState();
  const visible = useMemo(
    () => buildVisibleSchoolNav({ showUnavailable: false, may: may ?? undefined }),
    [may],
  );
  const active = useMemo(() => resolveActiveSchoolItem(pathname), [pathname]);

  return (
    <Screen title="School Administration" subtitle="All permitted school management pages">
      <Card>
        {visible.topItems.map((item) => (
          <Row
            key={item.id}
            icon={item.icon}
            title={item.label}
            badge={active?.item.id === item.id ? <Badge label="Active" tone="accent" /> : undefined}
            onPress={() => router.navigate(item.href as Href)}
          />
        ))}
      </Card>
      {visible.groups.map((entry) => {
        const expanded =
          Boolean(navState.expandedGroups[entry.group.id]) || active?.groupId === entry.group.id;
        return (
          <Card key={entry.group.id}>
            <Pressable
              style={styles.groupHead}
              onPress={() => toggleSchoolGroup(entry.group.id)}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              accessibilityLabel={`${entry.group.label} group`}>
              <Icon name={entry.group.icon} size={18} color={theme.accentText} />
              <Text style={styles.groupTitle}>{entry.group.label}</Text>
              <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={16} color={theme.textSecondary} />
            </Pressable>
            {expanded ? (
              <View style={styles.groupBody}>
                {entry.items.map((item) => (
                  <Row
                    key={item.id}
                    icon={item.icon}
                    title={item.label}
                    badge={active?.item.id === item.id ? <Badge label="Active" tone="accent" /> : undefined}
                    onPress={() => router.navigate(item.href as Href)}
                  />
                ))}
              </View>
            ) : null}
          </Card>
        );
      })}
      {visible.standaloneItems.length > 0 ? (
        <Card>
          {visible.standaloneItems.map((item) => (
            <Row
              key={item.id}
              icon={item.icon}
              title={item.label}
              badge={active?.item.id === item.id ? <Badge label="Active" tone="accent" /> : undefined}
              onPress={() => router.navigate(item.href as Href)}
            />
          ))}
        </Card>
      ) : null}
      {DESIGN_DATA ? null : <SignInAComputer />}
    </Screen>
  );
}

/** On phones: everything in the portal's menu that the tab bar can't fit. */
export default function MoreScreen() {
  const { portal } = usePortal();
  // A teacher's list keeps to the workspace they chose and what their roles there carry, like the menu.
  const all = useOptionalPortalMenu(portal);
  // Lists what this phone's tab bar has no room for (the bar fits more tabs on a wider phone).
  const { width } = useWindowDimensions();
  if (portal === 'command') {
    return <CommandAdminMoreMenu />;
  }
  if (portal === 'school') {
    return <SchoolAdminMoreMenu />;
  }
  const { tabs } = tabBar(all, phoneTabSlots(width));
  const rest = all.filter((i) => !tabs.includes(i));
  return (
    <Screen title="More" subtitle={`Everything in ${PORTAL_LABELS[portal]}`}>
      {/* The rest of the portal's menu, so it is the page's navigation landmark (audit D-41). */}
      <View role="navigation" accessibilityLabel="More">
        <Card>
          {rest.map((i) => (
            <Row key={i.key} icon={i.icon} title={i.label} onPress={() => router.navigate(i.href as Href)} />
          ))}
        </Card>
      </View>
      {DESIGN_DATA ? null : <SignInAComputer />}
    </Screen>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    groupHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
      minHeight: 44,
    },
    groupTitle: {
      ...Type.bodyStrong,
      color: t.text,
      flex: 1,
    },
    groupBody: {
      marginTop: Spacing.one,
      gap: Spacing.one,
    },
    subWrap: {
      marginTop: Spacing.two,
      gap: Spacing.one,
    },
    subHead: {
      ...Type.overline,
      color: t.textSecondary,
      paddingHorizontal: Spacing.one,
    },
  });
}
