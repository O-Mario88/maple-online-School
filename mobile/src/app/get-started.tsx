import { Image } from '@/components/picture';
import { router } from 'expo-router';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { AUTH_SKY, AuthPhoneTop, AuthTopBar, FitScale } from '@/features/auth/AuthChrome';
import { AuthPage } from '@/features/auth/AuthPage';
import { CountryFlag, Crest, RoleCards, Select, Steps, SubjectChips, Summary } from '@/features/auth/onboarding/OnboardingParts';
import { useSaveSetup, useSetupWizard } from '@/features/auth/onboarding/setup-api';
import { type Onboarding, useOnboarding, type Wizard } from '@/features/auth/onboarding/useOnboarding';
import { choiceOf, wizardFromSample } from '@/features/auth/onboarding/wizard';
import { Button, Loading, PageTitle } from '@/components/ui';
import { useAuth } from '@/lib/auth/auth-context';
import { toast } from '@/lib/toast';
import { Brand } from '@/features/public/palette';
import { LightOnly } from '@/hooks/use-theme';
import { mockData } from '@/lib/mock';
import { Maple } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';

const DESKTOP_MIN = 900;
// The reference's desktop frame is 1178 × 1024 (the white bar at (18, 10), the page under it).
const REF_W = 1178;
const REF_H = 1024;
const PAGE_H = 940;
const GRADE_H = 179;
const GRADE_PAD = 12;
const GRADE_ROOM = GRADE_H - GRADE_PAD;
const ACTIONS_TOP = 881;

// For useSyncExternalStore: false while the static page renders and hydrates, true once the browser draws.
const NEVER_CHANGES = () => () => undefined;
const IN_BROWSER = () => true;
const ON_SERVER = () => false;
/** The design's phone frame shows the first four subjects. */
const SAMPLE_PHONE_CHIPS = 4;

const ROLE_HINT = 'Choose the option that best describes you. We’ll tailor the experience to your needs.';
const FIXED_ROLE_HINT = 'This is the account you signed up with. Choose your curriculum, class and subjects below.';

interface ScreenProps {
  w: Wizard;
  o: Onboarding;
  onContinue: () => void;
  busy: boolean;
}

function ContinueButton({ style, onContinue, busy }: { style: StyleProp<ViewStyle>; onContinue: () => void; busy: boolean }) {
  return (
    <Pressable style={[style, busy && styles.busy]} onPress={onContinue} disabled={busy} accessibilityRole="button" accessibilityState={{ busy }}>
      <Text style={styles.continueText}>{busy ? 'Saving…' : 'Continue to Your Dashboard'}</Text>
      <Icon name="arrowRight" size={16} color={Brand.surface} />
    </Pressable>
  );
}

function Curriculum({ o }: { o: Onboarding }) {
  return (
    <Text style={styles.selectText} numberOfLines={1}>
      <Text style={styles.selectStrong}>{o.curriculum.code}</Text>
      {o.curriculum.name ? ` (${o.curriculum.name})` : ''}
    </Text>
  );
}

function Desktop({ w, o, onContinue, busy }: ScreenProps) {
  // A class with a rule about its electives can have more to say than the design's card holds: the card grows.
  const [gradeHeight, setGradeHeight] = useState(0);
  const extra = Math.max(0, Math.ceil(gradeHeight) - GRADE_ROOM);
  return (
    <FitScale refWidth={REF_W} refHeight={REF_H} extra={extra}>
      <View style={styles.bar}>
        <AuthTopBar width={1142} />
      </View>
      <View style={[styles.page, { height: PAGE_H + extra }]}>
        {w.note ? <Image source={w.note} style={styles.note} contentFit="contain" accessibilityLabel="Quality education for a brighter future" /> : null}
        <Text style={styles.eyebrow}>GET STARTED</Text>
        <PageTitle style={styles.title}>
          Let’s set up your Maple experience
        </PageTitle>
        <Text style={styles.sub}>A few quick steps to personalize your learning journey.</Text>
        <View style={styles.stepsDesk}>
          <Steps />
        </View>

        <View style={[styles.box, styles.roleBox]}>
          <Text style={styles.h}>1. I am a...</Text>
          <Text style={styles.hSub}>{o.roleFixed ? FIXED_ROLE_HINT : ROLE_HINT}</Text>
          <View style={styles.rolesDesk}>
            <RoleCards w={w} o={o} />
          </View>
        </View>

        <View style={[styles.box, styles.countryBox]}>
          <Text style={styles.h2}>2. Country & Curriculum</Text>
          <Text style={styles.hSub}>Select your country and curriculum so we can show you the right content.</Text>
          <View style={styles.twoCols}>
            <View style={styles.colCountry}>
              <Text style={styles.label}>Country</Text>
              <Select label={`Country: ${o.country.name}`} onPress={o.nextCountry} lead={<CountryFlag country={o.country} />}>
                <Text style={styles.selectText}>{o.country.name}</Text>
              </Select>
            </View>
            <View style={styles.flex}>
              <Text style={styles.label}>Curriculum / Exam Board</Text>
              <Select label={`Curriculum: ${o.curriculum.code}`} onPress={o.nextCurriculum} lead={<Crest curriculum={o.curriculum} />}>
                <Curriculum o={o} />
              </Select>
            </View>
          </View>
        </View>

        <View style={[styles.box, styles.gradeBox, { height: GRADE_H + extra }]}>
          <View onLayout={(e) => setGradeHeight(e.nativeEvent.layout.height)}>
            <Text style={styles.h2}>3. Grade & Target Subjects</Text>
            <Text style={styles.hSub}>Choose your current grade and the subjects you want to focus on.</Text>
            <View style={styles.twoCols}>
              <View style={styles.colGrade}>
                <Text style={styles.label}>Grade / Class</Text>
                <View style={styles.gradeSelect}>
                  <Select label={`Grade: ${o.grade}`} onPress={o.nextGrade} chevron="chevronRight">
                    <Text style={styles.gradeText}>{o.grade}</Text>
                  </Select>
                </View>
              </View>
              <View style={styles.flex}>
                <Text style={styles.label}>
                  {o.note ? (
                    'Electives'
                  ) : (
                    <>
                      Target Subjects <Text style={styles.muted}>(Select all that apply)</Text>
                    </>
                  )}
                </Text>
                <SubjectChips o={o} />
              </View>
            </View>
          </View>
        </View>

        <View style={styles.summaryBox}>
          <Summary o={o} tip={o.roleFixed ? 'You can change these settings any time on this page.' : undefined} />
        </View>

        <Pressable style={[styles.back, { top: ACTIONS_TOP + extra }]} onPress={() => (router.canGoBack() ? router.back() : router.push('/welcome'))} accessibilityRole="button">
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <ContinueButton style={[styles.continue, { top: ACTIONS_TOP + extra }]} onContinue={onContinue} busy={busy} />
      </View>
    </FitScale>
  );
}

function Phone({ w, o, onContinue, busy, chipLimit }: ScreenProps & { chipLimit?: number }) {
  return (
    <>
      <AuthPhoneTop />
      <PageScroll contentContainerStyle={styles.phone}>
        <Steps phone />
        <PageTitle style={styles.titleP}>
          {'Let’s set up your\nMaple experience'}
        </PageTitle>
        <Text style={styles.subP}>A few quick steps to personalize your learning journey.</Text>
        <View style={styles.cardP}>
          <Text style={styles.hP}>1. I am a...</Text>
          <Text style={styles.hSubP}>{o.roleFixed ? 'This is the account you signed up with.' : 'Choose the option that best describes you.'}</Text>
          <RoleCards w={w} o={o} phone />
        </View>
        <View style={styles.cardP}>
          <Text style={styles.hP}>2. Country & Curriculum</Text>
          <Text style={styles.hSubP}>Select your country and curriculum.</Text>
          <Select phone label={`Country: ${o.country.name}`} onPress={o.nextCountry} lead={<CountryFlag country={o.country} />}>
            <Text style={styles.selectText}>{o.country.name}</Text>
          </Select>
          <Select phone label={`Curriculum: ${o.curriculum.code}`} onPress={o.nextCurriculum} lead={<Crest curriculum={o.curriculum} />}>
            <Text style={styles.selectSmall} numberOfLines={1}>
              <Text style={styles.selectStrong}>{o.curriculum.code}</Text>
              {o.curriculum.name ? ` (${o.curriculum.name})` : ''}
            </Text>
          </Select>
        </View>
        <View style={styles.cardP}>
          <Text style={styles.hP}>3. Grade & Target Subjects</Text>
          <Text style={styles.hSubP}>Choose your grade and subjects.</Text>
          <Select phone label={`Grade: ${o.grade}`} onPress={o.nextGrade}>
            <Text style={styles.selectText}>{o.grade}</Text>
          </Select>
          <SubjectChips o={o} phone limit={chipLimit} />
        </View>
        <ContinueButton style={styles.continueP} onContinue={onContinue} busy={busy} />
      </PageScroll>
    </>
  );
}

/**
 * Inventory 2: the 3-step set-up wizard (role, country and curriculum, class and subjects), built to its
 * reference. Sample builds draw the design's sample; real builds set up the signed-in account from its
 * country's curriculum (GET/PUT /api/v1/curriculum/setup/), with its role fixed. Visitors sign up first.
 */
export default function GetStartedScreen() {
  const mock = useMemo(() => mockData(), []);
  const sample = useMemo(() => (mock ? wizardFromSample(mock.publicPages.onboardingWizard) : null), [mock]);
  const { width } = useWindowDimensions();
  const desktop = width >= DESKTOP_MIN;
  if (sample) return <WizardScreen w={sample} desktop={desktop} chipLimit={SAMPLE_PHONE_CHIPS} onContinue={() => router.push('/')} />;
  return <AccountSetup desktop={desktop} />;
}

/** The signed-in account's set-up: saved, then on to its dashboard. */
function AccountSetup({ desktop }: { desktop: boolean }) {
  const { status } = useAuth();
  // The static page is rendered before the session is known; draw the loading page until the browser takes over.
  const mounted = useSyncExternalStore(NEVER_CHANGES, IN_BROWSER, ON_SERVER);
  const setup = useSetupWizard(mounted && status === 'signedIn');
  const save = useSaveSetup();

  if (!mounted || status === 'restoring' || (status === 'signedIn' && setup.status === 'loading')) {
    return (
      <AuthPage title="Let’s set up your Maple experience">
        <Loading label="Loading your set-up" />
      </AuthPage>
    );
  }
  if (status !== 'signedIn') {
    return (
      <AuthPage title="Let’s set up your Maple experience" sub="Create your account first. Set-up saves your curriculum, class and subjects to it.">
        <View style={styles.actions}>
          <Button label="Create an account" onPress={() => router.push('/sign-up')} />
          <Button label="Sign in" variant="secondary" onPress={() => router.push('/sign-in')} />
        </View>
      </AuthPage>
    );
  }
  if (setup.status === 'failed') {
    return (
      <AuthPage title="We couldn’t load your set-up" sub="Check your connection and try again.">
        <Button label="Try again" variant="secondary" onPress={setup.retry} />
      </AuthPage>
    );
  }
  if (setup.status !== 'ready') return null;
  const w = setup.wizard;
  if (w.countries.length === 0) {
    return (
      <AuthPage title="Nothing to set up yet" sub="Maple has no curriculum to choose from yet.">
        <Button label="Go to your dashboard" onPress={() => router.replace('/')} />
      </AuthPage>
    );
  }
  const onContinue = async (o: Onboarding) => {
    const choice = choiceOf(w, o.pick);
    if (!choice) return;
    const saved = await save.submit(choice);
    if (saved.status === 'failed') return toast(saved.error.message);
    if (saved.status === 'done') router.replace('/');
  };
  return <WizardScreen w={w} desktop={desktop} busy={save.busy} onContinue={onContinue} />;
}

function WizardScreen({ w, desktop, chipLimit, busy = false, onContinue }: { w: Wizard; desktop: boolean; chipLimit?: number; busy?: boolean; onContinue: (o: Onboarding) => void }) {
  const o = useOnboarding(w);
  const go = () => onContinue(o);
  return (
    <LightOnly>
      <SafeAreaView style={desktop ? styles.sky : styles.phoneSafe} edges={['top', 'left', 'right']}>
        {desktop ? <Desktop w={w} o={o} onContinue={go} busy={busy} /> : <Phone w={w} o={o} onContinue={go} busy={busy} chipLimit={chipLimit} />}
      </SafeAreaView>
    </LightOnly>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sky: { flex: 1, backgroundColor: AUTH_SKY },
  bar: { position: 'absolute', left: 18, top: 10 },
  page: { position: 'absolute', left: 18, top: 77, width: 1142, backgroundColor: Maple.canvas, borderBottomLeftRadius: 14, borderBottomRightRadius: 14 },
  note: { position: 'absolute', left: 917, top: 5, width: 180, height: 130 },
  eyebrow: { position: 'absolute', left: 52, top: 25, fontSize: 13, fontWeight: '600', letterSpacing: 0.4, color: Brand.blue },
  title: { position: 'absolute', left: 52, top: 44, fontSize: 40, fontWeight: '700', color: Brand.ink, letterSpacing: -1 },
  sub: { position: 'absolute', left: 52, top: 99, fontSize: 18, color: Maple.body },
  stepsDesk: { position: 'absolute', left: 52, top: 132 },
  box: { position: 'absolute', left: 28, width: 825, paddingHorizontal: 25, borderRadius: 18, backgroundColor: Brand.surface },
  roleBox: { top: 185, height: 346, paddingTop: 12 },
  countryBox: { top: 545, height: 134, paddingTop: 12 },
  gradeBox: { top: 692, paddingTop: GRADE_PAD },
  h: { fontSize: 23, fontWeight: '700', color: Brand.ink },
  h2: { fontSize: 21, fontWeight: '700', color: Brand.ink },
  hSub: { marginTop: 7, fontSize: 13.5, color: Maple.body },
  rolesDesk: { marginTop: 14 },
  twoCols: { flexDirection: 'row', gap: 25, marginTop: 14 },
  colCountry: { width: 342 },
  colGrade: { width: 185 },
  label: { marginBottom: 6, fontSize: 13.5, color: Brand.ink },
  muted: { color: Maple.body },
  selectText: { fontSize: 13.5, color: Brand.ink },
  selectSmall: { fontSize: 11.5, color: Brand.ink },
  selectStrong: { fontWeight: '600' },
  gradeSelect: { height: 40 },
  gradeText: { fontSize: 14, fontWeight: '500', color: Brand.ink },
  summaryBox: { position: 'absolute', left: 867, top: 185, width: 251 },
  back: { position: 'absolute', left: 29, width: 117, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 7, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.blueSoft },
  backText: { fontSize: 14.5, color: Brand.ink },
  continue: { position: 'absolute', left: 800, width: 302, height: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 7, backgroundColor: Maple.blue },
  busy: { opacity: 0.7 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 },
  continueText: { fontSize: 14.5, fontWeight: '500', color: Brand.surface },
  phoneSafe: { flex: 1, backgroundColor: Maple.canvas },
  phone: { gap: 14, padding: 16, paddingBottom: 32 },
  titleP: { marginTop: 8, fontSize: 25, lineHeight: 29, fontWeight: '700', color: Brand.ink, letterSpacing: -0.5 },
  subP: { marginTop: -6, fontSize: 14.5, lineHeight: 20, color: Maple.body },
  cardP: { gap: 10, padding: 12, borderRadius: 16, backgroundColor: Brand.surface },
  hP: { fontSize: 17, fontWeight: '700', color: Brand.ink },
  hSubP: { marginTop: -6, fontSize: 12, color: Maple.body },
  continueP: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 9, backgroundColor: Maple.blue },
});
