import { Image, type Picture } from '@/components/picture';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { AUTH_SKY, AuthPhoneTop, AuthTopBar, FitScale } from '@/features/auth/AuthChrome';
import { FlowSteps, type StepState } from '@/features/auth/FlowSteps';
import { type Claimer, type ClaimPreview, claimArtFrom, previewFromSample, useApiClaimer } from '@/features/public/claim/claim-api';
import { Brand } from '@/features/public/palette';
import { LightOnly } from '@/hooks/use-theme';
import type { IconName } from '@/lib/icons';
import { openAfterSignIn } from '@/lib/auth/after-sign-in';
import { useAuth } from '@/lib/auth/auth-context';
import { CLAIM_CODE_LENGTH, claimLinkFor, cleanClaimCode as cleanCode, parentSignUpFor } from '@/lib/auth/claim-code';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';
import { Maple, Radii, TypeScale } from '@/constants/maple';
import { Button, PageTitle } from '@/components/ui';
import { PageScroll } from '@/components/shell/PageScroll';

/** What the page draws: its pictures (the scanner only where a scan can be shown), and the code's length. */
interface Claim {
  art: { panel: Picture; card: Picture; scanner?: Picture };
  codeLength: number;
  /** The sample card's code, which the sample's "scan" reads. */
  code?: string;
}
type Stage = 'enter' | 'verify';

const DESKTOP_MIN = 900;
// The reference's desktop frame: 1160 × 990 (bar at (16, 14), photo panel x 26–393, claim card x 403–866, help column x 872–1128).
const REF_W = 1160;
const REF_H = 990;

const PROMISES: readonly { icon: IconName; title: string; body: string }[] = [
  { icon: 'people', title: 'View progress', body: 'See attendance, grades\nand learning activities' },
  { icon: 'cap', title: 'Get updates', body: 'Receive announcements\nand teacher messages' },
  { icon: 'shield', title: 'Secure & private', body: 'Only parents with the school’s\ncode can link to your child' },
  { icon: 'phone', title: 'Stay connected', body: 'Support your child’s growth\nanytime, anywhere' },
];
const ENTER_CODE = { title: 'Enter the claim code', body: 'Type the 8-character code from your child’s Parent Claim card.' };
const NEXT = [
  { title: 'Scan or enter the claim code', body: 'Use your child’s school-provided QR code or 8-character code.' },
  { title: 'Verify child details', body: 'Check the code shows your child’s name, class and school.' },
  { title: 'Confirm and link', body: 'Once verified, your child will be linked to your account.' },
  { title: 'Access your child’s profile', body: 'View progress, attend updates and stay connected.' },
] as const;

/** Where the page can show a scan, it offers one; otherwise it asks for the code typed (real builds have no camera here). */
function canScan(c: Claim): boolean {
  return c.art.scanner != null && c.code != null;
}

function steps(stage: Stage, scanning: boolean): { label: string; short: string; state: StepState }[] {
  const at = stage === 'enter' ? 0 : 1;
  return [scanning ? 'Scan or Enter Code' : 'Enter Claim Code', 'Verify Child Details', 'Confirm & Link', 'Complete'].map((label, i) => ({
    label,
    short: [scanning ? 'Scan Code' : 'Enter Code', 'Verify Details', 'Confirm', 'Complete'][i],
    state: i < at ? 'done' : i === at ? 'current' : 'todo',
  }));
}

/** A Parent Claim card's QR code opens this page with its code (?code=ABCD-EFGH), so the code is filled in. */
function useClaim(c: Claim, claimer: Claimer, signedOut: boolean) {
  const given = useLocalSearchParams<{ code?: string }>().code;
  const scanned = typeof given === 'string' ? cleanCode(given, c.codeLength) : '';
  const [tab, setTab] = useState<'scan' | 'code'>(canScan(c) && !scanned ? 'scan' : 'code');
  const [code, setCode] = useState(scanned);
  const [stage, setStage] = useState<Stage>('enter');
  const [preview, setPreview] = useState<ClaimPreview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [askSignIn, setAskSignIn] = useState(false);
  const failed = (e: unknown) => setProblem(e instanceof Error ? e.message : 'Something went wrong. Please try again.');

  const check = async (typed: string) => {
    setProblem(null);
    if (signedOut) {
      setAskSignIn(true);
      return;
    }
    setBusy(true);
    try {
      setPreview(await claimer.check(typed));
      setStage('verify');
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  };
  const confirm = async () => {
    setProblem(null);
    setBusy(true);
    try {
      await claimer.link(code);
      toast('Your child is linked to your account.');
      router.replace('/');
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  };
  const back = () => {
    setStage('enter');
    setPreview(null);
    setProblem(null);
  };
  return {
    tab,
    setTab,
    code,
    setCode: (v: string) => setCode(cleanCode(v, c.codeLength)),
    ready: code.length === c.codeLength && !busy,
    stage,
    preview,
    problem,
    busy,
    askSignIn: askSignIn && signedOut,
    next: () => void check(code),
    scan: (sample: string) => {
      setCode(cleanCode(sample, c.codeLength));
      void check(sample);
    },
    confirm: () => void confirm(),
    back,
  };
}
type Form = ReturnType<typeof useClaim>;

function Tabs({ f, phone = false }: { f: Form; phone?: boolean }) {
  const items = [
    { key: 'scan' as const, label: 'Scan QR Code', icon: 'qr' as const },
    { key: 'code' as const, label: 'Enter Claim Code', icon: 'grid' as const },
  ];
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {items.map((t) => {
        const on = f.tab === t.key;
        return (
          <Pressable key={t.key} style={[styles.tab, phone && styles.tabP, on && styles.tabOn]} onPress={() => f.setTab(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <Icon name={t.icon} size={17} color={on ? Brand.blue : Brand.ink} />
            <Text style={[styles.tabText, phone && styles.tabTextP, on && styles.tabTextOn]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function EnterBlock({ c, f, phone = false }: { c: Claim; f: Form; phone?: boolean }) {
  return (
    <>
      {canScan(c) ? <Tabs f={f} phone={phone} /> : null}
      {canScan(c) && f.tab === 'scan' ? (
        <>
          <Image source={c.art.scanner} style={phone ? styles.scannerP : styles.scanner} contentFit="cover" accessibilityLabel="Hold the Parent Claim card inside the frame" />
          <Pressable
            style={[styles.primary, phone && styles.primaryP]}
            accessibilityRole="button"
            onPress={() => {
              // Sample data has no camera: reading the sample card's code stands in for a scan.
              if (c.code) f.scan(c.code);
            }}>
            <Icon name="camera" size={18} color={Brand.surface} />
            <Text style={styles.primaryText}>Open Camera and Scan QR Code</Text>
          </Pressable>
          <View style={styles.or}>
            <View style={styles.line} />
            <Text style={styles.orText}>or</Text>
            <View style={styles.line} />
          </View>
        </>
      ) : null}
      <Text style={styles.label}>{`Enter the ${c.codeLength}-character claim code`}</Text>
      <View style={[styles.codeRow, phone && styles.codeRowP]}>
        <TextInput style={[styles.input, phone && styles.inputP]} value={f.code} onChangeText={f.setCode} placeholder="e.g. A7K9M3D2" placeholderTextColor={Maple.faint} autoCapitalize="characters" autoCorrect={false} accessibilityLabel="Claim code" />
        <Pressable style={[styles.cont, phone && styles.contP, f.ready && styles.contOn]} disabled={!f.ready} onPress={f.next} accessibilityRole="button" accessibilityState={{ disabled: !f.ready, busy: f.busy }}>
          <Text style={styles.contText}>{f.busy ? 'Checking…' : 'Continue'}</Text>
          <Icon name="arrowRight" size={16} color={Brand.surface} />
        </Pressable>
      </View>
      <Problem f={f} />
      {f.askSignIn ? <SignInFirst code={f.code} /> : null}
    </>
  );
}

function Problem({ f }: { f: Form }) {
  if (!f.problem) return null;
  return (
    <Text style={styles.problem} accessibilityRole="alert">
      {f.problem}
    </Text>
  );
}

/** A visitor who isn't signed in links a child from their parent account; the code comes back with them. */
function SignInFirst({ code }: { code: string }) {
  const go = (path: Href) => {
    openAfterSignIn(claimLinkFor(code));
    router.push(path);
  };
  return (
    <View style={styles.signIn} accessibilityLiveRegion="polite">
      <Text style={styles.signInText}>Sign in with your parent account to claim your child. New to Maple? Create a parent account first.</Text>
      <View style={styles.signInRow}>
        <Button label="Sign in" compact onPress={() => go('/sign-in')} />
        <Button label="Create a parent account" variant="secondary" compact onPress={() => go(parentSignUpFor(code) as Href)} />
      </View>
    </View>
  );
}

function VerifyBlock({ f }: { f: Form }) {
  return (
    <View style={styles.verify}>
      <Text style={styles.h}>2. Is this your child?</Text>
      <Text style={styles.sub}>{`Code ${f.code} matches this learner. Check the details before you link.`}</Text>
      <View style={styles.match}>
        {(f.preview?.rows ?? []).map(([k, v]) => (
          <View key={k} style={styles.matchRow}>
            <Text style={styles.matchKey}>{k}</Text>
            <Text style={styles.matchVal}>{v}</Text>
          </View>
        ))}
      </View>
      <Pressable style={[styles.primary, f.busy && styles.dim]} disabled={f.busy} onPress={f.confirm} accessibilityRole="button" accessibilityState={{ busy: f.busy }}>
        <Icon name="check" size={18} color={Brand.surface} />
        <Text style={styles.primaryText}>{f.busy ? 'Linking…' : 'Yes, link my child'}</Text>
      </Pressable>
      <Problem f={f} />
      <Pressable style={styles.notMine} onPress={f.back} accessibilityRole="button">
        <Text style={styles.notMineText}>Not my child — enter another code</Text>
      </Pressable>
    </View>
  );
}

function SecureBox({ phone = false }: { phone?: boolean }) {
  return (
    <View style={[styles.secure, phone && styles.secureP]}>
      <View style={styles.lock}>
        <Icon name="lock" size={20} color={Brand.blue} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.secureTitle}>Secure & Verified</Text>
        <Text style={styles.secureText}>
          {phone ? 'Each claim code is issued by your child’s school, works once and expires after 30 days.' : 'Each claim code is issued by your child’s school, works once and expires after 30 days. This ensures only the parents or guardians the school gives it to can link to a child’s profile.'}
        </Text>
      </View>
    </View>
  );
}

function Desktop({ c, f }: { c: Claim; f: Form }) {
  return (
    <FitScale refWidth={REF_W} refHeight={REF_H}>
      <View style={styles.bar}>
        <AuthTopBar width={1128} />
      </View>
      <View style={styles.page} />
      <View style={styles.steps}>
        <FlowSteps steps={steps(f.stage, canScan(c))} lineWidth={48} />
      </View>
      <View style={styles.panel}>
        <Image source={c.art.panel} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel="A parent and child smiling at a phone" />
        <Text style={styles.hero} accessibilityRole="header">
          {'Connect\nwith '}
          <Text style={styles.heroAccent}>Your Child</Text>
        </Text>
        <Text style={styles.heroSub}>{`Stay involved in your child’s learning journey. Claim your child’s profile using the school-issued ${canScan(c) ? 'QR code or claim code' : 'claim code'}.`}</Text>
        <View style={styles.promises}>
          {PROMISES.map((p) => (
            <View key={p.title} style={styles.promise}>
              <Icon name={p.icon} size={32} color={Brand.surface} />
              <View>
                <Text style={styles.promiseTitle}>{p.title}</Text>
                <Text style={styles.promiseBody}>{p.body}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>
      <View style={styles.mid}>
        {f.stage === 'enter' ? (
          <>
            <Text style={styles.h}>{canScan(c) ? '1. Scan Your Parent Claim QR Code' : '1. Enter Your Parent Claim Code'}</Text>
            <Text style={styles.sub}>{canScan(c) ? 'Use the QR code provided by your child’s school, or enter the claim code manually.' : 'Type the code from the Parent Claim card your child’s school gave you.'}</Text>
            <EnterBlock c={c} f={f} />
          </>
        ) : (
          <VerifyBlock f={f} />
        )}
        <View style={styles.secureWrap}>
          <SecureBox />
        </View>
      </View>
      <View style={[styles.side, styles.whereCard]}>
        <Text style={styles.sideTitle}>Where to find the claim code?</Text>
        <Text style={styles.sideBody}>{`You can find the Parent Claim ${canScan(c) ? 'QR Code' : 'code'} on the card provided by your child’s school or in the school welcome letter.`}</Text>
        <Image source={c.art.card} style={styles.claimCard} contentFit="contain" accessibilityLabel="An example Parent Claim card" />
      </View>
      <View style={[styles.side, styles.nextCard]}>
        <Text style={styles.sideTitle}>Next Steps</Text>
        {(canScan(c) ? NEXT : [ENTER_CODE, ...NEXT.slice(1)]).map((n, i) => (
          <View key={n.title} style={styles.next}>
            <View style={styles.nextNum}>
              <Text style={styles.nextNumText}>{String(i + 1)}</Text>
            </View>
            <View style={styles.flex}>
              <Text style={styles.nextTitle}>{n.title}</Text>
              <Text style={styles.nextBody}>{n.body}</Text>
            </View>
          </View>
        ))}
      </View>
    </FitScale>
  );
}

function Phone({ c, f }: { c: Claim; f: Form }) {
  return (
    <>
      <AuthPhoneTop />
      <PageScroll contentContainerStyle={styles.phone} keyboardShouldPersistTaps="handled">
        <FlowSteps steps={steps(f.stage, canScan(c))} phone />
        {f.stage === 'enter' ? (
          <>
            <PageTitle style={styles.titleP}>
              Claim Your Child
            </PageTitle>
            <Text style={styles.subP}>{canScan(c) ? 'Scan the school-issued Parent Claim QR Code or enter the claim code manually.' : 'Enter the claim code from the Parent Claim card your child’s school gave you.'}</Text>
            <EnterBlock c={c} f={f} phone />
          </>
        ) : (
          <VerifyBlock f={f} />
        )}
        <SecureBox phone />
      </PageScroll>
    </>
  );
}

/** The sample build's claim: the sample card's code checks out as the sample learner. */
function sampleClaimer(match: Parameters<typeof previewFromSample>[0]): Claimer {
  return { check: async () => previewFromSample(match), link: async () => undefined };
}

/**
 * Inventory 6: a parent links their child with the school's Parent Claim code, built to its reference.
 * Sample builds draw the sample card and learner; real builds check the code with the API and link
 * the signed-in parent (useApiClaimer), with the photo and example card from the API's site images.
 */
export default function ClaimChildScreen() {
  const mock = useMemo(() => mockData(), []);
  const { width } = useWindowDimensions();
  const { status } = useAuth();
  const apiClaimer = useApiClaimer();
  const sample = mock?.publicPages.claimChild;
  const c: Claim = useMemo(() => sample ?? { art: claimArtFrom(), codeLength: CLAIM_CODE_LENGTH }, [sample]);
  const claimer = sample ? sampleClaimer(sample.match) : apiClaimer;
  const f = useClaim(c, claimer, !sample && status !== 'signedIn');
  return <ClaimScreen c={c} f={f} desktop={width >= DESKTOP_MIN} />;
}

function ClaimScreen({ c, f, desktop }: { c: Claim; f: Form; desktop: boolean }) {
  return (
    <LightOnly>
      <SafeAreaView style={desktop ? styles.sky : styles.phoneSafe} edges={['top', 'left', 'right']}>
        {desktop ? <Desktop c={c} f={f} /> : <Phone c={c} f={f} />}
      </SafeAreaView>
    </LightOnly>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sky: { flex: 1, backgroundColor: AUTH_SKY },
  bar: { position: 'absolute', left: 16, top: 5 },
  page: { position: 'absolute', left: 16, top: 72, width: 1128, height: 918, backgroundColor: Maple.canvas, borderBottomLeftRadius: 14, borderBottomRightRadius: 14 },
  steps: { position: 'absolute', left: 106, top: 85 },
  panel: { position: 'absolute', left: 26, top: 134, width: 367, height: 846, overflow: 'hidden', borderRadius: 18 },
  hero: { position: 'absolute', left: 34, top: 28, fontSize: 38, lineHeight: 41, fontWeight: '800', color: Brand.surface, letterSpacing: -0.8 },
  heroAccent: { color: Maple.blueLine },
  heroSub: { position: 'absolute', left: 34, top: 120, width: 290, fontSize: 17, lineHeight: 23, color: Maple.blueSelected },
  promises: { position: 'absolute', left: 34, top: 230, gap: 16 },
  promise: { flexDirection: 'row', alignItems: 'flex-start', gap: 26 },
  promiseTitle: { fontSize: 14, fontWeight: '600', color: Brand.surface },
  promiseBody: { marginTop: 2, fontSize: 12.5, lineHeight: 17, color: Maple.blueSelected },
  mid: { position: 'absolute', left: 403, top: 134, width: 463, height: 818, paddingHorizontal: 22, paddingTop: 26, borderRadius: 18, backgroundColor: Brand.surface },
  h: { fontSize: 22, fontWeight: '700', color: Brand.ink, letterSpacing: -0.4 },
  sub: { marginTop: 8, marginBottom: 16, fontSize: 14, lineHeight: 19, color: Maple.body },
  tabs: { flexDirection: 'row', gap: 5 },
  tab: { flex: 1, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: 6, borderWidth: 1, borderColor: Maple.border, backgroundColor: Brand.surface },
  tabP: { height: 42, gap: 8 },
  tabOn: { borderWidth: 2, borderColor: Brand.blue },
  tabText: { fontSize: 13.5, color: Brand.ink },
  tabTextP: { fontSize: 12.5 },
  tabTextOn: { color: Brand.blue, fontWeight: '500' },
  scanner: { width: 427, height: 316, marginTop: 13, borderRadius: 6 },
  scannerP: { width: '100%', aspectRatio: 427 / 316, marginTop: 4, borderRadius: 8 },
  primary: { height: 45, marginTop: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: 6, backgroundColor: Maple.blue },
  primaryP: { height: 46, marginTop: 4 },
  primaryText: { fontSize: 14, fontWeight: '500', color: Brand.surface },
  or: { flexDirection: 'row', alignItems: 'center', gap: 18, marginVertical: 14 },
  line: { flex: 1, height: 1, backgroundColor: Maple.borderStrong },
  orText: { fontSize: 14, color: Maple.body },
  label: { marginBottom: 8, fontSize: 14, color: Brand.ink },
  codeRow: { flexDirection: 'row', gap: 10 },
  codeRowP: { flexDirection: 'column' },
  input: { flex: 1, height: 46, paddingHorizontal: 14, borderRadius: 6, borderWidth: 1, borderColor: Maple.border, backgroundColor: Brand.surface, fontSize: 14, color: Brand.ink, letterSpacing: 1 },
  inputP: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', height: 44 },
  cont: { width: 137, height: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 6, backgroundColor: Maple.blue },
  contP: { width: '100%', height: 46 },
  contOn: { backgroundColor: Maple.blue },
  contText: { fontSize: 14.5, color: Brand.surface },
  secureWrap: { position: 'absolute', left: 22, right: 22, top: 697 },
  secure: { flexDirection: 'row', gap: 20, padding: 14, paddingLeft: 12, borderRadius: 16, backgroundColor: Maple.blueSoft },
  secureP: { marginTop: 4 },
  lock: { width: 40, height: 40, borderRadius: 20, backgroundColor: Brand.surface, alignItems: 'center', justifyContent: 'center' },
  secureTitle: { fontSize: 14, fontWeight: '600', color: Brand.ink },
  secureText: { marginTop: 8, fontSize: 10.5, lineHeight: 16, color: Maple.body },
  verify: { gap: 14 },
  match: { borderRadius: 8, borderWidth: 1, borderColor: Maple.border },
  matchRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: Maple.border },
  matchKey: { fontSize: 13, color: Maple.body },
  matchVal: { fontSize: 13, fontWeight: '600', color: Brand.ink },
  notMine: { alignSelf: 'center', paddingVertical: 6 },
  notMineText: { fontSize: 13, color: Brand.blue },
  dim: { opacity: 0.6 },
  problem: { ...TypeScale.meta, color: Maple.error, marginTop: 8 },
  signIn: { gap: 10, marginTop: 12, padding: 14, borderRadius: Radii.card, borderWidth: 1, borderColor: Brand.line, backgroundColor: Brand.surface },
  signInText: { ...TypeScale.meta, color: Maple.body },
  signInRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  side: { position: 'absolute', left: 872, width: 256, borderRadius: 18, backgroundColor: Brand.surface, paddingHorizontal: 17 },
  whereCard: { top: 153, height: 314, paddingTop: 16, backgroundColor: Maple.blueSoft },
  nextCard: { top: 484, height: 366, paddingTop: 14 },
  sideTitle: { fontSize: 15, fontWeight: '700', color: Brand.ink },
  sideBody: { marginTop: 10, fontSize: 12.5, lineHeight: 18, color: Maple.body },
  claimCard: { width: 224, height: 190, marginTop: 14, alignSelf: 'center' },
  next: { flexDirection: 'row', gap: 16, marginTop: 20 },
  nextNum: { width: 34, height: 34, borderRadius: 17, backgroundColor: Maple.blue, alignItems: 'center', justifyContent: 'center' },
  nextNumText: { fontSize: 14, fontWeight: '600', color: Brand.surface },
  nextTitle: { fontSize: 12.5, fontWeight: '600', color: Brand.ink },
  nextBody: { marginTop: 4, fontSize: 11, lineHeight: 16, color: Maple.secondary },
  phoneSafe: { flex: 1, backgroundColor: Maple.canvas },
  phone: { gap: 14, padding: 16, paddingBottom: 32 },
  titleP: { marginTop: 4, fontSize: 22, fontWeight: '700', color: Brand.ink },
  subP: { marginTop: -6, fontSize: 14, lineHeight: 19, color: Maple.body },
});
