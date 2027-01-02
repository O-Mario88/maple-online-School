import { Link, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PageTitle } from '@/components/ui/page-title';
import { Button, ErrorText, Field } from '@/components/ui/primitives';
import { Brand } from '@/features/public/palette';
import { useRanOut } from '@/lib/auth/after-sign-in';
import { useAuth, useStartFree } from '@/lib/auth/auth-context';
import { MOCK_DATA } from '@/lib/mock';
import type { MockData } from '@/mock';
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';

type Art = MockData['publicPages']['signInArt'];

// The reference's other ways in and the dummy accounts belong to the sample build, and a real build leaves their code
// out. Email and password is the only way the API has, so a real build opens straight on that form (T-07, SP-011).
const sample =
  process.env.EXPO_PUBLIC_MOCK_DATA === 'true'
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports -- only so can the bundler leave the file out
      (require('./SampleSignIn') as typeof import('./SampleSignIn'))
    : null;
/** Why the person is signing in again, and where it takes them. */
function RanOutNote({ phone }: { phone: boolean }) {
  const ranOut = useRanOut();
  if (!ranOut) return null;
  return (
    <View style={[styles.note, phone && styles.noteP]} role="status">
      <Text style={[styles.noteText, phone && styles.noteTextP]}>
        Your sign-in ran out. Sign in to {ranOut.page ? 'go back to ' : 'carry on'}
        {ranOut.page ? <Text style={styles.notePage}>{ranOut.page}</Text> : null}.{ranOut.kept ? ' What you wrote is kept on this device.' : ''}
      </Text>
    </View>
  );
}

/** Email and password: the way to sign in that works today. */
function EmailForm({ onBack, phone }: { onBack?: () => void; phone: boolean }) {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canSubmit = email.trim() !== '' && password !== '' && !busy;

  async function submit() {
    if (!canSubmit) return;
    setError(null);
    setBusy(true);
    try {
      await signIn(email, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not sign in. Please try again.');
      setBusy(false);
    }
  }

  return (
    <View style={styles.form}>
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" placeholder="you@school.org" returnKeyType="next" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={submit} />
      <ErrorText message={error} />
      <Button label="Sign in" onPress={submit} disabled={!canSubmit} busy={busy} />
      <View style={styles.formLinks}>
        {onBack ? (
          <Pressable onPress={onBack} accessibilityRole="button">
            <Text style={[styles.link, phone && styles.linkP]}>← Other ways to sign in</Text>
          </Pressable>
        ) : null}
        <Link href="/forgot-password" style={[styles.link, phone && styles.linkP]} accessibilityRole="link">
          Forgot password?
        </Link>
      </View>
    </View>
  );
}

/** The sign-in card: Sign In / Create Account tabs, the ways in, and the security note. Desktop sizes are the reference's pixels. */
export function SignInCard({ art, phone = false }: { art?: Art; phone?: boolean }) {
  const startFree = useStartFree();
  const [mode, setMode] = useState<'pick' | 'email'>(MOCK_DATA ? 'pick' : 'email');
  const p = phone;
  return (
    <View style={[styles.card, p && styles.cardP]}>
      <View style={styles.tabs} accessibilityRole="tablist">
        <View style={styles.tab} accessibilityRole="tab" accessibilityState={{ selected: true }}>
          <Text style={[styles.tabText, styles.tabOn, p && styles.tabTextP]}>Sign In</Text>
          <View style={styles.tabLine} />
        </View>
        <Pressable style={styles.tab} onPress={() => router.replace('/sign-up')} accessibilityRole="tab" accessibilityState={{ selected: false }}>
          <Text style={[styles.tabText, p && styles.tabTextP]}>Create Account</Text>
        </Pressable>
      </View>

      <PageTitle style={[styles.title, p && styles.titleP]}>
        Let’s get you in
      </PageTitle>
      <Text style={[styles.sub, p && styles.subP]}>
        {mode === 'email' ? 'Sign in with your email and password.' : 'Choose the easiest and most secure way to access your Maple account.'}
      </Text>

      <RanOutNote phone={p} />
      {mode === 'email' || !sample ? (
        <EmailForm onBack={MOCK_DATA ? () => setMode('pick') : undefined} phone={p} />
      ) : (
        <sample.Methods art={art} phone={p} onEmail={() => setMode('email')} />
      )}

      <Link href="/qr-login" style={[styles.link, styles.badge, p && styles.linkP]} accessibilityRole="link">
        Have a school badge? Use Classroom login
      </Link>
      {startFree ? (
        <Pressable onPress={startFree} accessibilityRole="button" style={styles.browseFree}>
          <Text style={[styles.link, p && styles.linkP]}>Not ready to sign up? Browse free resources first</Text>
        </Pressable>
      ) : null}
      <View style={[styles.secure, p && styles.secureP]}>
        <Icon name="shield" size={p ? 24 : 30} color={Brand.blue} />
        <View style={styles.flex}>
          <Text style={[styles.secureTitle, p && styles.secureTitleP]}>Secure & Private</Text>
          <Text style={[styles.secureText, p && styles.secureTextP]}>We use industry-standard encryption to keep your account and data safe.</Text>
        </View>
      </View>
      {MOCK_DATA && sample ? <sample.DummyAccounts /> : null}
      {MOCK_DATA && p ? (
        <Link href="/welcome" style={[styles.link, styles.preview, p && styles.linkP]} accessibilityRole="link">
          Design preview: public pages
        </Link>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { width: 547, minHeight: 903, paddingHorizontal: 35, paddingTop: 22, paddingBottom: 30, borderRadius: 18, backgroundColor: Brand.surface, shadowColor: Palette.blue950j, shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 8 } },
  cardP: { width: '100%', height: 'auto', paddingHorizontal: 14, paddingTop: 8, paddingBottom: 16, borderRadius: 16 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Maple.disabledSurface },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 14 },
  tabText: { fontSize: 18, color: Maple.body },
  tabTextP: { fontSize: 13 },
  tabOn: { color: Brand.blue, fontWeight: '600' },
  tabLine: { position: 'absolute', left: 0, right: 0, bottom: -1, height: 3, borderRadius: 2, backgroundColor: Brand.blue },
  title: { marginTop: 26, fontSize: 36, lineHeight: 42, fontWeight: '700', color: Brand.ink, letterSpacing: -0.8 },
  titleP: { marginTop: 16, fontSize: 22, lineHeight: 27, letterSpacing: -0.4 },
  sub: { marginTop: 10, fontSize: 16.5, lineHeight: 24, color: Maple.body },
  subP: { marginTop: 6, fontSize: 12, lineHeight: 17 },
  note: { marginTop: 22, paddingHorizontal: 13, paddingVertical: 11, borderRadius: 10, backgroundColor: Maple.blueSoft },
  noteP: { marginTop: 14 },
  noteText: { fontSize: 13.5, lineHeight: 19, color: Brand.blue },
  noteTextP: { fontSize: 12, lineHeight: 17 },
  notePage: { fontWeight: '700' },
  secure: { flexDirection: 'row', alignItems: 'center', gap: 26, marginTop: 20, paddingLeft: 32, paddingRight: 24, paddingVertical: 22, borderRadius: 16, backgroundColor: Maple.blueSoft },
  secureP: { gap: 14, marginTop: 14, paddingLeft: 16, paddingRight: 14, paddingVertical: 14 },
  secureTitle: { fontSize: 15, fontWeight: '700', color: Brand.ink },
  secureTitleP: { fontSize: 12 },
  secureText: { marginTop: 6, fontSize: 14, lineHeight: 20, color: Maple.body },
  secureTextP: { marginTop: 3, fontSize: 10.5, lineHeight: 15 },
  form: { gap: 14, marginTop: 24 },
  formLinks: { flexDirection: 'row', justifyContent: 'space-between' },
  badge: { marginTop: 12, textAlign: 'center' },
  link: { fontSize: 14, fontWeight: '600', color: Brand.blue, paddingVertical: 6 },
  browseFree: { alignSelf: 'center', marginTop: 4 },
  linkP: { fontSize: 13 },
  preview: { marginTop: 10, textAlign: 'center' },
});
