import { Image, type Picture } from '@/components/picture';
import { router } from 'expo-router';
import { type ComponentRef, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { AUTH_SKY, AuthPhoneTop, AuthTopBar, FitScale } from '@/features/auth/AuthChrome';
import { useBadgeSignIn } from '@/features/auth/quick/quick-api';
import { ScanFrame, type Scanner, useScanner } from '@/features/auth/ScanFrame';
import { Brand } from '@/features/public/palette';
import { LightOnly } from '@/hooks/use-theme';
import { API_URL } from '@/lib/api/client';
import type { IconName } from '@/lib/icons';
import { mockData } from '@/lib/mock';
import type { MockData } from '@/mock';
import { Maple } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';

type Qr = MockData['publicPages']['qrLogin'];

const DESKTOP_MIN = 900;
// The reference's desktop frame: 1188 × 985 (bar at (18, 15), photo panel x 18–478, badge card x 478–921, help column x 933–1174).
const REF_W = 1188;
const REF_H = 985;

const STEPS = [
  { title: 'Open the camera', body: 'Allow camera access on your device.' },
  { title: 'Scan your QR badge', body: 'Hold your school QR badge in front of the camera.' },
  { title: 'Enter your 4-digit PIN', body: 'Type the 4 numbers you see on your badge.' },
  { title: 'Join your class', body: 'You’ll be signed in and taken to your class automatically.' },
] as const;
const PROMISES: readonly { icon: IconName; title: string; body: string }[] = [
  { icon: 'sparkle', title: 'Fast & easy', body: 'Get to your class in seconds' },
  { icon: 'lock', title: 'Safe & secure', body: 'Designed for younger learners' },
  { icon: 'people', title: 'Made for the classroom', body: 'Simple, visual and child-friendly' },
];
const HELP = ['Can’t scan your badge?', 'Forgot your PIN?', 'Ask your teacher for help.'] as const;

const BADGE_LENGTH = 12;
const PIN_LENGTH = 4;
const sitePicture = (key: string) => ({ uri: `${API_URL}/api/v1/site/assets/qr-login/${key}` });
const LIVE_ART = { panel: sitePicture('panel.jpg'), scanner: sitePicture('scanner.jpg'), kids: sitePicture('kids.png') };
const NOT_A_BADGE = 'That QR code isn’t a Maple badge. Hold the badge your school gave you inside the frame.';
/** A badge's code as typed, without case, spaces or hyphens. */
const squashed = (raw: string) => raw.toUpperCase().replace(/[\s-]/g, '');
/** The badge code in a scanned QR code, or null when it isn't a badge's. */
const scannedBadge = (raw: string) => (/^[A-Z0-9]{12}$/.test(squashed(raw)) ? squashed(raw) : null);

/** What stands between the scan frame and the PIN: the code to type instead of scanning. */
interface TypedCode {
  label: string;
  placeholder: string;
  name: string;
  /** How many characters are kept, and whether they are enough to move on. */
  max: number;
  value: string;
  set: (v: string) => void;
  full: boolean;
}
/** The page's working parts: the sample's in a design build, the camera and the API's in a real one. */
interface Login {
  art: { panel: Picture; scanner: Picture; kids: Picture };
  pin: Pin;
  typed: TypedCode;
  scanner: Pick<Scanner, 'open' | 'read'>;
  onScan?: () => void;
  ready: boolean;
  problem: string | null;
  onLogin: () => void;
}

function usePin(length: number) {
  const [digits, setDigits] = useState<readonly string[]>(() => Array.from({ length }, () => ''));
  const refs = useRef<(ComponentRef<typeof TextInput> | null)[]>([]);
  const set = (i: number, v: string) => {
    const d = v.replace(/\D/g, '').slice(-1);
    setDigits((cur) => cur.map((x, k) => (k === i ? d : x)));
    if (d !== '' && i < length - 1) refs.current[i + 1]?.focus();
  };
  return { digits, set, refs, full: digits.every((d) => d !== '') };
}
type Pin = ReturnType<typeof usePin>;

function PinBoxes({ pin, phone = false }: { pin: Pin; phone?: boolean }) {
  return (
    <View style={[styles.pins, phone && styles.pinsP]}>
      {pin.digits.map((d, i) => (
        <TextInput
          key={i}
          ref={(r) => {
            pin.refs.current[i] = r;
          }}
          style={[styles.pin, phone && styles.pinP]}
          value={d}
          onChangeText={(v) => pin.set(i, v)}
          keyboardType="number-pad"
          secureTextEntry
          maxLength={1}
          placeholder="•"
          placeholderTextColor={Maple.faint}
          textAlign="center"
          accessibilityLabel={`PIN digit ${i + 1}`}
        />
      ))}
    </View>
  );
}

function ScanHeader({ phone = false }: { phone?: boolean }) {
  return (
    <View style={styles.scanHead}>
      <View style={[styles.camBox, phone && styles.camBoxP]}>
        <Icon name="camera" size={phone ? 24 : 30} color={Brand.blue} />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.scanTitle, phone && styles.scanTitleP]} accessibilityRole="header">
          Scan Your QR Badge
        </Text>
        <Text style={[styles.scanSub, phone && styles.scanSubP]}>Point your camera at your school QR badge to log in.</Text>
      </View>
    </View>
  );
}

/** The scan frame. In a real build tapping it opens the camera inside it. */
function Badge({ l, phone = false }: { l: Login; phone?: boolean }) {
  const frame = <ScanFrame scanner={l.scanner} picture={l.art.scanner} style={phone ? styles.scannerP : styles.scanner} label="Hold your QR badge inside the frame" />;
  if (!l.onScan || l.scanner.open) return frame;
  return (
    <Pressable onPress={l.onScan} accessibilityRole="button" accessibilityLabel="Open the camera to scan your badge">
      {frame}
    </Pressable>
  );
}

function CodeBox({ typed, open, onOpen, onUse, phone = false }: { typed: TypedCode; open: boolean; onOpen: () => void; onUse: () => void; phone?: boolean }) {
  return (
    <View style={[styles.code, phone && styles.codeP]}>
      <Icon name="grid" size={22} color={Brand.blue} />
      {open ? (
        <View style={styles.flex}>
          <Text style={styles.codeLabel}>{typed.label}</Text>
          <View style={styles.codeRow}>
            <TextInput style={styles.codeInput} value={typed.value} onChangeText={(v) => typed.set(v.slice(0, typed.max))} placeholder={typed.placeholder} placeholderTextColor={Maple.faint} autoCapitalize="characters" autoCorrect={false} accessibilityLabel={typed.name} />
            <Pressable style={[styles.codeGo, typed.full && styles.codeGoOn]} disabled={!typed.full} onPress={onUse} accessibilityRole="button" accessibilityLabel={`Use ${typed.name.toLowerCase()}`} accessibilityHint="Moves on to your PIN">
              <Icon name="chevronRight" size={16} color={Brand.surface} />
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable style={styles.codeClosed} onPress={onOpen} accessibilityRole="button">
          <Text style={styles.codeLabel}>{typed.label}</Text>
          <Icon name="chevronRight" size={16} color={Brand.ink} />
        </Pressable>
      )}
    </View>
  );
}

function Problem({ text }: { text: string | null }) {
  return text ? (
    <Text style={styles.problem} accessibilityRole="alert">
      {text}
    </Text>
  ) : null;
}

function LoginButton({ onLogin, ready, phone = false }: { onLogin: () => void; ready: boolean; phone?: boolean }) {
  return (
    <Pressable style={[styles.login, phone && styles.loginP, ready && styles.loginOn]} disabled={!ready} onPress={onLogin} accessibilityRole="button" accessibilityState={{ disabled: !ready }}>
      <Text style={[styles.loginText, phone && styles.loginTextP]}>Log in to My Class</Text>
      <Icon name="chevronRight" size={phone ? 16 : 20} color={Brand.surface} />
    </Pressable>
  );
}

function HelpBox({ phone = false }: { phone?: boolean }) {
  return (
    <View style={[styles.help, phone && styles.helpP]}>
      <Icon name="help" size={26} color={Brand.blue} />
      <View style={styles.flex}>
        <Text style={styles.helpTitle}>Need help?</Text>
        {HELP.map((h) => (
          <Pressable key={h} style={styles.helpTarget} onPress={() => router.push('/help')} accessibilityRole="link">
            <Text style={styles.helpLink}>{h}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Divider() {
  return (
    <View style={styles.divider}>
      <View style={styles.line} />
      <Text style={styles.dividerText}>After scanning, enter your 4-digit PIN</Text>
      <View style={styles.line} />
    </View>
  );
}

function Desktop({ l }: { l: Login }) {
  return (
    <FitScale refWidth={REF_W} refHeight={REF_H}>
      <View style={styles.bar}>
        <AuthTopBar width={1168} />
      </View>
      <View style={styles.panel}>
        <Image source={l.art.panel} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel="A smiling learner holding her Maple QR badge" />
        <Text style={styles.hero} accessibilityRole="header">
          {'Quick\nClassroom\n'}
          <Text style={styles.heroAccent}>Login</Text>
        </Text>
        <Text style={styles.heroSub}>{'Just scan your QR badge\nand enter your 4-digit PIN.'}</Text>
        <View style={styles.promises}>
          {PROMISES.map((p) => (
            <View key={p.title} style={styles.promise}>
              <Icon name={p.icon} size={30} color={Brand.surface} />
              <View>
                <Text style={styles.promiseTitle}>{p.title}</Text>
                <Text style={styles.promiseBody}>{p.body}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>
      <View style={[styles.card, styles.mid]}>
        <ScanHeader />
        <Badge l={l} />
        <CodeBox typed={l.typed} open onOpen={() => undefined} onUse={() => l.pin.refs.current[0]?.focus()} />
        <Divider />
        <PinBoxes pin={l.pin} />
        <Problem text={l.problem} />
        <LoginButton ready={l.ready} onLogin={l.onLogin} />
      </View>
      <View style={[styles.card, styles.side]}>
        <Text style={styles.howTitle}>How it works</Text>
        {STEPS.map((s, i) => (
          <View key={s.title} style={styles.how}>
            <View style={styles.howCol}>
              <View style={styles.howNum}>
                <Text style={styles.howNumText}>{String(i + 1)}</Text>
              </View>
              {i < STEPS.length - 1 ? <View style={styles.howLine} /> : null}
            </View>
            <View style={styles.flex}>
              <Text style={styles.howStep}>{s.title}</Text>
              <Text style={styles.howBody}>{s.body}</Text>
            </View>
          </View>
        ))}
        <Image decorative source={l.art.kids} style={styles.kids} contentFit="contain" />
        <Text style={styles.motto}>Learn • Grow • Belong</Text>
        <Text style={styles.mottoSub}>A brighter future together.</Text>
        <View style={styles.helpWrap}>
          <HelpBox />
        </View>
      </View>
    </FitScale>
  );
}

function Phone({ l }: { l: Login }) {
  const [codeOpen, setCodeOpen] = useState(false);
  return (
    <>
      <AuthPhoneTop />
      <PageScroll contentContainerStyle={styles.phone} keyboardShouldPersistTaps="handled">
        <ScanHeader phone />
        <Badge l={l} phone />
        <CodeBox typed={l.typed} open={codeOpen || l.typed.value !== ''} onOpen={() => setCodeOpen(true)} onUse={() => l.pin.refs.current[0]?.focus()} phone />
        <Divider />
        <PinBoxes pin={l.pin} phone />
        <Problem text={l.problem} />
        <LoginButton ready={l.ready} onLogin={l.onLogin} phone />
        <HelpBox phone />
      </PageScroll>
    </>
  );
}

/** A real build: the learner scans their badge or types its code, then its PIN, and the API signs them in. */
function LiveQrLogin({ desktop }: { desktop: boolean }) {
  const pin = usePin(PIN_LENGTH);
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const signIn = useBadgeSignIn();
  const badge = squashed(code);
  const scanner = useScanner((data) => {
    const read = scannedBadge(data);
    if (!read) return NOT_A_BADGE;
    setCode(read);
    setProblem(null);
    pin.refs.current[0]?.focus();
    return null;
  });
  const onLogin = async () => {
    setProblem(null);
    const sent = await signIn.submit({ badge, pin: pin.digits.join('') });
    if (sent.status === 'failed') setProblem(sent.error.message);
    if (sent.status === 'done') router.replace('/');
  };
  const full = badge.length === BADGE_LENGTH;
  const l: Login = {
    art: LIVE_ART,
    pin,
    // Spaces and hyphens a badge's code is typed with are kept while typing.
    typed: { label: 'Or enter your badge code', placeholder: 'e.g. ABCD EFGH JK23', name: 'Badge code', max: BADGE_LENGTH + 4, value: code, set: setCode, full },
    scanner,
    onScan: () => {
      setProblem(null);
      void scanner.start();
    },
    ready: pin.full && full && !signIn.busy,
    problem: problem ?? scanner.problem,
    onLogin,
  };
  return <Frame l={l} desktop={desktop} />;
}

function Frame({ l, desktop }: { l: Login; desktop: boolean }) {
  return (
    <LightOnly>
      <SafeAreaView style={desktop ? styles.sky : styles.phoneSafe} edges={['top', 'left', 'right']}>
        {desktop ? <Desktop l={l} /> : <Phone l={l} />}
      </SafeAreaView>
    </LightOnly>
  );
}

/**
 * Inventory 3: young learners sign in with their school badge and a 4-digit PIN. A real build scans the badge (made on
 * Rosters) with the camera inside the design's frame, or takes the code printed on it where the design's sample takes a
 * class code, which nothing would look up.
 */
export default function QrLoginScreen() {
  const mock = useMemo(() => mockData(), []);
  const { width } = useWindowDimensions();
  const desktop = width >= DESKTOP_MIN;
  if (!mock) return <LiveQrLogin desktop={desktop} />;
  return <SampleQrLogin q={mock.publicPages.qrLogin} desktop={desktop} />;
}

const NO_CAMERA = { open: false, read: () => undefined };

function SampleQrLogin({ q, desktop }: { q: Qr; desktop: boolean }) {
  const pin = usePin(q.pinLength);
  const [code, setCode] = useState('');
  // Design preview: the badge scan and PIN check need the camera and the API, so this goes to the home screen.
  const typed = { label: 'Or enter your class code', placeholder: `Enter ${q.classCodeLength}-digit class code`, name: 'Class code', max: q.classCodeLength, value: code, set: setCode, full: code.length === q.classCodeLength };
  return <Frame l={{ art: q.art, pin, typed, scanner: NO_CAMERA, ready: pin.full, problem: null, onLogin: () => router.push('/') }} desktop={desktop} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sky: { flex: 1, backgroundColor: AUTH_SKY },
  bar: { position: 'absolute', left: 18, top: 13 },
  panel: { position: 'absolute', left: 18, top: 80, width: 460, height: 890, overflow: 'hidden', borderBottomLeftRadius: 14 },
  hero: { position: 'absolute', left: 37, top: 38, fontSize: 47, lineHeight: 48, fontWeight: '800', color: Brand.surface, letterSpacing: -1.2 },
  heroAccent: { color: Maple.blueLine },
  heroSub: { position: 'absolute', left: 37, top: 194, fontSize: 20, lineHeight: 28, color: Maple.blueSelected },
  promises: { position: 'absolute', left: 38, top: 282, gap: 20 },
  promise: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  promiseTitle: { fontSize: 16, fontWeight: '600', color: Brand.surface },
  promiseBody: { marginTop: 3, fontSize: 13.5, color: Maple.blueSelected },
  card: { position: 'absolute', borderRadius: 18, backgroundColor: Brand.surface },
  mid: { left: 478, top: 108, width: 443, height: 844, paddingHorizontal: 25, paddingTop: 24 },
  side: { left: 933, top: 108, width: 241, height: 840, paddingHorizontal: 12, paddingTop: 26 },
  scanHead: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  camBox: { width: 68, height: 68, borderRadius: 16, backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  camBoxP: { width: 56, height: 56, borderRadius: 14 },
  scanTitle: { fontSize: 25, fontWeight: '700', color: Brand.ink, letterSpacing: -0.4 },
  scanTitleP: { fontSize: 20 },
  scanSub: { marginTop: 8, fontSize: 13, color: Maple.body },
  scanSubP: { fontSize: 12 },
  scanner: { width: 394, height: 369, marginTop: 21, borderRadius: 10 },
  scannerP: { width: '100%', aspectRatio: 394 / 369, borderRadius: 12 },
  code: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 23, paddingHorizontal: 14, paddingVertical: 16, borderRadius: 16, backgroundColor: Maple.blueSoft },
  codeP: { marginTop: 0, paddingVertical: 14 },
  codeClosed: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  codeLabel: { fontSize: 13.5, color: Brand.ink },
  codeRow: { flexDirection: 'row', gap: 6, marginTop: 9 },
  codeInput: { flex: 1, height: 36, paddingHorizontal: 12, borderRadius: 6, borderWidth: 1, borderColor: Maple.border, backgroundColor: Brand.surface, fontSize: 12.5, color: Brand.ink },
  codeGo: { width: 36, height: 36, borderRadius: 6, backgroundColor: Maple.blueLine, alignItems: 'center', justifyContent: 'center' },
  codeGoOn: { backgroundColor: Brand.blue },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 26 },
  line: { flex: 1, height: 1, backgroundColor: Maple.blueSelected },
  dividerText: { fontSize: 13.5, color: Maple.navy },
  pins: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginTop: 22 },
  pinsP: { marginTop: 0 },
  pin: { width: 66, height: 66, textAlign: 'center', borderRadius: 9, borderWidth: 1, borderColor: Maple.border, backgroundColor: Brand.surface, fontSize: 24, color: Brand.ink },
  pinP: { width: 52, height: 52, fontSize: 20 },
  login: { height: 68, marginTop: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: 10, backgroundColor: Maple.blueLine },
  loginP: { height: 48, marginTop: 0 },
  loginOn: { backgroundColor: Brand.blue },
  loginText: { fontSize: 17, fontWeight: '600', color: Brand.surface },
  loginTextP: { fontSize: 15 },
  howTitle: { fontSize: 17, fontWeight: '700', color: Brand.ink, marginBottom: 18 },
  how: { flexDirection: 'row', gap: 14 },
  howCol: { alignItems: 'center' },
  howNum: { width: 32, height: 32, borderRadius: 16, backgroundColor: Brand.blue, alignItems: 'center', justifyContent: 'center' },
  howNumText: { fontSize: 14, fontWeight: '600', color: Brand.surface },
  howLine: { width: 1, flex: 1, minHeight: 40, marginVertical: 4, backgroundColor: Maple.blueLine },
  howStep: { fontSize: 13.5, fontWeight: '600', color: Brand.ink },
  howBody: { marginTop: 6, marginBottom: 22, fontSize: 11.5, lineHeight: 17, color: Maple.body },
  kids: { width: 200, height: 156, alignSelf: 'center', marginTop: 2 },
  motto: { marginTop: 10, fontSize: 14, fontWeight: '700', color: Brand.ink, textAlign: 'center' },
  mottoSub: { marginTop: 4, fontSize: 12, color: Maple.body, textAlign: 'center' },
  helpWrap: { marginTop: 42 },
  help: { flexDirection: 'row', gap: 14, padding: 14, borderRadius: 16, backgroundColor: Maple.blueSoft },
  helpP: { paddingVertical: 16 },
  helpTitle: { fontSize: 14, fontWeight: '600', color: Brand.ink, marginBottom: 6 },
  // Tall enough to tap at the desktop's scale too (WCAG 2.5.8, 24px).
  helpTarget: { minHeight: 28, justifyContent: 'center' },
  helpLink: { paddingVertical: 2, fontSize: 12, color: Brand.blue, textDecorationLine: 'underline' },
  phoneSafe: { flex: 1, backgroundColor: Maple.canvas },
  phone: { gap: 16, padding: 16, paddingBottom: 32 },
  problem: { marginTop: 14, fontSize: 13.5, color: Maple.errorText },
});
