import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Brand } from '@/features/public/palette';
import { useAuth } from '@/lib/auth/auth-context';
import type { IconName } from '@/lib/icons';
import { mockApi } from '@/lib/mock';
import type { MockData } from '@/mock';
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';

/**
 * The parts of the sign-in card only the sample build draws: the reference's ways to sign in, and the dummy accounts.
 * SignInCard leaves this file out of a real build. A method moves to the card once its server side exists.
 */
type Art = MockData['publicPages']['signInArt'];
type Method = 'whatsapp' | 'email' | 'phonePin' | 'google' | 'apple' | 'passkey';

interface MethodInfo {
  key: Method;
  title: string;
  detail?: string;
  icon: IconName;
  tint: string;
}

const PRIMARY: readonly MethodInfo[] = [
  { key: 'whatsapp', title: 'Continue with WhatsApp', detail: 'Sign in with your WhatsApp number', icon: 'chat', tint: Maple.success },
  { key: 'email', title: 'Continue with Email', detail: 'Sign in with your email and password', icon: 'mail', tint: Maple.blue },
  { key: 'phonePin', title: 'Continue with Phone + PIN', detail: 'Enter your phone number and receive a PIN', icon: 'phone', tint: Maple.blue },
];
const OTHERS: readonly MethodInfo[] = [
  { key: 'google', title: 'Continue with Google', icon: 'globe', tint: Maple.blue },
  { key: 'apple', title: 'Continue with Apple', icon: 'person', tint: Palette.black },
  { key: 'passkey', title: 'Use a passkey', detail: 'Sign in with your biometric (Face ID, Touch ID, Windows Hello)', icon: 'fingerprint', tint: Maple.blue },
];

function Logo({ m, art, size }: { m: MethodInfo; art?: Art; size: number }) {
  const photo = art?.[m.key];
  if (photo) return <Image decorative source={photo} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: m.tint, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={m.icon} size={size * 0.5} color={Brand.surface} />
    </View>
  );
}

function Row({ m, art, phone, tall, onPress }: { m: MethodInfo; art?: Art; phone: boolean; tall: boolean; onPress: () => void }) {
  const p = phone;
  const logo = m.detail ? (p ? 34 : 44) : p ? 26 : 32;
  return (
    <Pressable style={[styles.row, p && styles.rowP, tall ? (p ? styles.tallP : styles.tall) : p ? styles.shortP : styles.short]} onPress={onPress} accessibilityRole="button" accessibilityLabel={m.title}>
      <Logo m={m} art={art} size={logo} />
      <View style={styles.flex}>
        <Text style={[styles.rowTitle, p && styles.rowTitleP]}>{m.title}</Text>
        {m.detail ? <Text style={[styles.rowDetail, p && styles.rowDetailP]}>{m.detail}</Text> : null}
      </View>
      <Icon name="chevronRight" size={p ? 16 : 20} color={Brand.ink} />
    </Pressable>
  );
}

/** The reference's ways to sign in. Only email works; the others say they are coming. */
export function Methods({ art, phone: p, onEmail }: { art?: Art; phone: boolean; onEmail: () => void }) {
  const [soon, setSoon] = useState<string | null>(null);
  const choose = (m: MethodInfo) => (m.key === 'email' ? onEmail() : setSoon(`${m.title} is coming soon. Use Continue with Email for now.`));
  return (
    <>
      <View style={[styles.list, p && styles.listP]}>
        {PRIMARY.map((m) => (
          <Row key={m.key} m={m} art={art} phone={p} tall onPress={() => choose(m)} />
        ))}
      </View>
      <View style={[styles.or, p && styles.orP]}>
        <View style={styles.orLine} />
        <Text style={[styles.orText, p && styles.orTextP]}>or continue with</Text>
        <View style={styles.orLine} />
      </View>
      <View style={[styles.list, p && styles.listP]}>
        {OTHERS.map((m) => (
          <Row key={m.key} m={m} art={art} phone={p} tall={m.key === 'passkey'} onPress={() => choose(m)} />
        ))}
      </View>
      {soon ? (
        <Text style={[styles.soon, p && styles.soonP]} accessibilityLiveRegion="polite">
          {soon}
        </Text>
      ) : null}
    </>
  );
}

/** One tap signs in as a dummy account of each portal. */
export function DummyAccounts() {
  const { signIn } = useAuth();
  const demoLogin = async (key: 'student' | 'teacher' | 'parent' | 'institution' | 'admin') => {
    const mock = mockApi();
    if (!mock) return;
    const acc = mock.shared.setActiveDemoAccount(key);
    await signIn(acc.email, 'demo1234');
  };
  return (
    <View style={styles.demoBar}>
      <Text style={styles.demoTitle}>1-Tap Dummy Accounts (Test All 5 Portals):</Text>
      <View style={styles.demoRow}>
        {([
          { key: 'student', label: 'Student' },
          { key: 'teacher', label: 'Teacher' },
          { key: 'parent', label: 'Parent' },
          { key: 'institution', label: 'Institution' },
          { key: 'admin', label: 'Platform Admin' },
        ] as const).map((item) => (
          <Pressable
            key={item.key}
            style={styles.demoPill}
            onPress={() => void demoLogin(item.key)}
            accessibilityRole="button"
            accessibilityLabel={`Sign in as ${item.label} dummy account`}>
            <Text style={styles.demoPillText}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { gap: 13, marginTop: 24 },
  listP: { gap: 9, marginTop: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 22, paddingLeft: 20, paddingRight: 18, borderRadius: 10, borderWidth: 1, borderColor: Maple.border, backgroundColor: Brand.surface },
  rowP: { gap: 14, paddingLeft: 12, paddingRight: 12, borderRadius: 9 },
  tall: { height: 72 },
  short: { height: 59 },
  tallP: { minHeight: 52, paddingVertical: 8 },
  shortP: { height: 44 },
  rowTitle: { fontSize: 17.5, fontWeight: '600', color: Brand.ink },
  rowTitleP: { fontSize: 13 },
  rowDetail: { marginTop: 3, fontSize: 13.5, color: Maple.body, letterSpacing: -0.1 },
  rowDetailP: { marginTop: 2, fontSize: 10, lineHeight: 14 },
  or: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 26, marginBottom: -2 },
  orP: { marginTop: 16 },
  orLine: { flex: 1, height: 1, backgroundColor: Maple.blueSelected },
  orText: { fontSize: 14, color: Maple.body },
  orTextP: { fontSize: 11 },
  soon: { marginTop: 14, fontSize: 13.5, color: Brand.blue, textAlign: 'center' },
  soonP: { fontSize: 12 },
  demoBar: { marginTop: 12, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.blueSoft, gap: 6 },
  demoTitle: { fontSize: 11.5, fontWeight: '700', color: Palette.blue800 },
  demoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  demoPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: Maple.blue },
  demoPillText: { fontSize: 11.5, fontWeight: '700', color: Maple.surface },
});
