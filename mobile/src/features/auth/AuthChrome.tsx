import { router } from 'expo-router';
import { type ReactNode, useContext } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Icon } from '@/components/icon';
import { LanguageMenu } from '@/components/shell/LanguageMenu';
import { PageScroll } from '@/components/shell/PageScroll';
import { Brand } from '@/features/public/palette';
import { Maple } from '@/constants/maple';
import { MapleLogo } from '@/components/brand/MapleLogo';
import { PageScale } from '@/lib/page-scale';
import { useUiScaleRef } from '@/lib/ui-scale';
import { isServed } from '@/lib/served';

/** The light blue page behind the sign-in, onboarding and consent references. */
export const AUTH_SKY = Maple.canvas;

function Logo({ small = false }: { small?: boolean }) {
  return (
    <Pressable style={styles.logo} onPress={() => router.push(isServed('/welcome') ? '/welcome' : '/')} accessibilityRole="link">
      <MapleLogo markStyle={small ? styles.leafSmall : styles.leaf} />
    </Pressable>
  );
}

function Language({ small = false }: { small?: boolean }) {
  return (
    <LanguageMenu style={styles.action}>
      <Icon name="globe" size={small ? 19 : 21} color={Brand.ink} />
      <Text style={[styles.actionText, small && styles.actionTextSmall]}>English</Text>
      <Icon name="chevronDown" size={14} color={Brand.ink} />
    </LanguageMenu>
  );
}

/** Desktop: the white bar with the logo, language and Help, or `trailing` in Help's place (sizes are the references' pixels). */
export function AuthTopBar({ width, trailing }: { width: number; trailing?: ReactNode }) {
  return (
    <View style={[styles.bar, { width }]} role="navigation" accessibilityLabel="Site">
      <Logo />
      <View style={styles.actions}>
        <Language />
        {trailing ??
          (isServed('/help') ? (
            <Pressable style={styles.action} onPress={() => router.push('/help')} accessibilityRole="link">
              <Icon name="help" size={21} color={Brand.ink} />
              <Text style={styles.actionText}>Help</Text>
            </Pressable>
          ) : null)}
      </View>
    </View>
  );
}

/** Phones: the logo and the language picker. */
export function AuthPhoneTop() {
  return (
    <View style={styles.phoneTop} role="navigation" accessibilityLabel="Site">
      <Logo small />
      <Language small />
    </View>
  );
}

/**
 * Draws a reference-sized layout (refWidth × refHeight) scaled to fit the
 * window both ways and centred, so the whole screen shows without scrolling.
 */
export function FitScale({ refWidth, refHeight, extra = 0, children }: { refWidth: number; refHeight: number; /** How much taller than the design its content came out: the page then scrolls. */ extra?: number; children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  const scale = Math.min(width / refWidth, height / refHeight);
  const scaled = useUiScaleRef(scale);
  // What is drawn inside is this much larger or smaller on screen, so a title can be written to come out at the standard's size.
  const drawn = useContext(PageScale) * scale;
  // The screen still fills the window exactly; on the web the site footer follows below it.
  return (
    <PageScroll style={styles.fitScroll} contentContainerStyle={{ minHeight: height }}>
      <View style={styles.fitOuter}>
        <View style={{ width: refWidth * scale, height: (refHeight + extra) * scale }}>
          <View ref={scaled} style={[styles.fitInner, { width: refWidth, height: refHeight + extra, transform: [{ scale }] }]}>
            <PageScale.Provider value={drawn}>{children}</PageScale.Provider>
          </View>
        </View>
      </View>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bar: { height: 67, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 46, paddingRight: 34, borderTopLeftRadius: 14, borderTopRightRadius: 14, backgroundColor: Brand.surface },
  logo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  leaf: { width: 44, height: 44 },
  leafSmall: { width: 34, height: 34 },
  name: { fontSize: 23, lineHeight: 26, fontWeight: '700', color: Brand.ink, letterSpacing: -0.4 },
  nameSmall: { fontSize: 18, lineHeight: 20 },
  tag: { fontSize: 11.5, color: Brand.ink },
  tagSmall: { fontSize: 8.5 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 34 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  actionText: { fontSize: 14.5, color: Brand.ink },
  actionTextSmall: { fontSize: 13 },
  phoneTop: { height: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, backgroundColor: Brand.surface },
  fitScroll: { flex: 1, backgroundColor: AUTH_SKY },
  fitOuter: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: AUTH_SKY },
  fitInner: { transformOrigin: 'top left' },
});
