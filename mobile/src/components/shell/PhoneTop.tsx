import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapleLogo } from '@/components/brand/MapleLogo';
import { Icon } from '@/components/icon';
import { Maple, Radii } from '@/constants/maple';
import { useMe } from '@/lib/auth/auth-context';
import { HIDDEN } from '@/lib/hidden';
import { useUnreadCount } from '@/lib/inbox/queries';
import { PAGE_GUTTER_PHONE } from '@/lib/layout';
import { useUnreadMessages } from '@/lib/messages/unread';
import { usePhoneApp } from '@/lib/phone-app';
import { usePortal } from '@/lib/portal-context';
import { useSwitcher } from '@/lib/switcher-context';

import { LanguageMenu } from './LanguageMenu';
import { NavDrawer } from './LearnerChrome';

/** Counts past this show as this number with a plus sign. */
const MAX_SHOWN = 9;
/** From this width the logo shows its name and tagline beside the mark. */
const NAME_MIN = 470;
/** Below this width (the smallest phones) the controls and gaps shrink so the whole bar still fits a 320px phone. */
const ROOMY_PHONE = 375;
const BAR_HEIGHT = 56;
const CONTROL = 36;
const CONTROL_SMALL = 32;
const INK = Maple.navy;

type BarIcon = 'menu' | 'search' | 'chat' | 'bell';

/** A plain icon button, like the language globe, with a red count when something is unread. */
function IconButton({ icon, label, count = 0, small, onPress }: { icon: BarIcon; label: string; count?: number; small: boolean; onPress: () => void }) {
  const shown = count > MAX_SHOWN ? `${MAX_SHOWN}+` : String(count);
  // The name says what the badge draws, capped the same way, so the screen and a screen reader agree.
  const name = count > 0 ? `${label}, ${shown} unread` : label;
  return (
    <Pressable style={[styles.iconButton, small && styles.iconButtonSmall]} accessibilityRole="button" accessibilityLabel={name} hitSlop={4} onPress={onPress}>
      <Icon name={icon} size={small ? 18 : 20} color={INK} />
      {count > 0 ? (
        // The count is in the button's name; the badge only draws it, at one size (Android enlarges a capped text's
        // line all the same, which pushed the number out of its circle).
        <View style={styles.badge} {...HIDDEN}>
          <Text style={styles.badgeText} allowFontScaling={false}>{shown}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * The one top bar of every signed-in phone page, for every role (Dec 2026 reference): the menu, the logo,
 * search, messages and notifications with their unread counts, the language, and the profile that opens
 * the account and mode menu. The bottom tab bar stays; the menu opens the full menu drawer. In the iPhone and Android
 * phone apps there is no menu button (Edwin, 1 Jan 2027): the bottom bar and its More page are the whole menu, and the
 * logo starts where the page's content does.
 */
export function SignedInPhoneTop() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { portal } = usePortal();
  const switcher = useSwitcher();
  const me = useMe();
  const messages = useUnreadMessages();
  const notifications = useUnreadCount().data ?? 0;
  const [menu, setMenu] = useState(false);
  const phoneApp = usePhoneApp();
  const small = width < ROOMY_PHONE;
  const search: Href = portal === 'learner' ? '/learn/explore' : '/explore';
  const who = me.data?.full_name ?? 'Your account';
  const profile = switcher ? `${who}, ${switcher.label}. Account and mode` : `${who}. Account and mode`;
  return (
    <View testID="phone-top" style={[styles.bar, small && styles.barSmall, phoneApp && styles.barApp, { paddingTop: insets.top, height: BAR_HEIGHT + insets.top }]} role="banner">
      {phoneApp ? null : <IconButton icon="menu" label="Menu" small={small} onPress={() => setMenu(true)} />}
      <Pressable style={styles.brand} accessibilityRole="link" onPress={() => router.push('/')}>
        <MapleLogo markStyle={small ? styles.leafSmall : styles.leaf} markOnly={width < NAME_MIN} />
      </Pressable>
      <View style={styles.spacer} />
      <View style={[styles.actions, small && styles.actionsSmall]}>
        <IconButton icon="search" label="Search" small={small} onPress={() => router.push(search)} />
        <IconButton icon="chat" label="Messages" count={messages} small={small} onPress={() => router.push('/messages')} />
        <IconButton icon="bell" label="Notifications" count={notifications} small={small} onPress={() => router.push('/inbox')} />
        <LanguageMenu style={styles.globe}>
          <Icon name="globe" size={small ? 18 : 20} color={INK} />
        </LanguageMenu>
        <View style={styles.divider} />
        <Pressable style={styles.profile} accessibilityRole="button" accessibilityLabel={profile} hitSlop={4} onPress={switcher?.open}>
          <View style={[styles.avatar, small && styles.avatarSmall]}>
            <Icon name="user" size={small ? 16 : 18} color={Maple.blue} />
          </View>
          <Icon name="chevronDown" size={14} color={INK} />
        </Pressable>
      </View>
      {phoneApp ? null : <NavDrawer open={menu} onClose={() => setMenu(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    backgroundColor: Maple.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Maple.blueSelected,
  },
  barSmall: { gap: 6, paddingHorizontal: 8 },
  barApp: { paddingLeft: PAGE_GUTTER_PHONE },
  brand: { flexDirection: 'row', alignItems: 'center' },
  leaf: { width: 32, height: 32 },
  leafSmall: { width: 28, height: 28 },
  spacer: { flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionsSmall: { gap: 4 },
  // Plain icons like the language globe; the box only sizes the touch target.
  iconButton: { width: CONTROL, height: CONTROL, alignItems: 'center', justifyContent: 'center' },
  iconButtonSmall: { width: CONTROL_SMALL, height: CONTROL_SMALL },
  badge: {
    position: 'absolute',
    top: 1,
    right: 0,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Maple.error,
  },
  badgeText: { fontSize: 10, lineHeight: 12, fontWeight: '700', color: Maple.white },
  globe: { paddingHorizontal: 2 },
  divider: { width: 1, height: 24, backgroundColor: Maple.border },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  avatar: { width: CONTROL - 2, height: CONTROL - 2, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSoft },
  avatarSmall: { width: CONTROL_SMALL - 2, height: CONTROL_SMALL - 2 },
});
