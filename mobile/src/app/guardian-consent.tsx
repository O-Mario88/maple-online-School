import { Image } from '@/components/picture';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, EmptyState, Field, Loading, usePageTitle } from '@/components/ui';
import { AUTH_SKY, AuthPhoneTop, AuthTopBar, FitScale } from '@/features/auth/AuthChrome';
import { type ConsentStatus, useAskGuardian, useConsentStatus } from '@/features/auth/consent/consent-api';
import { type Channel, ChannelPicker, CHANNELS, type Consent, CONSENT_STEPS, ContactField, MessageBox, WhyBox } from '@/features/auth/consent/ConsentParts';
import { FlowSteps } from '@/features/auth/FlowSteps';
import { Brand } from '@/features/public/palette';
import { LightOnly } from '@/hooks/use-theme';
import { API_URL } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';
import { mockData } from '@/lib/mock';
import { Maple } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';
import { Overlay } from '@/constants/palette';

const DESKTOP_MIN = 900;
const LIVE_MAX = 1142;
// The reference's desktop frame: 1178 × 1010 (bar at (18, 14), photo panel at (18, 142), middle column x 398–902, right x 913–1153).
const REF_W = 1178;
const REF_H = 1010;

const NEXT: readonly { icon: IconName; title: string; body: string; done?: boolean }[] = [
  { icon: 'mail', title: '1. We send a verification link', body: 'Your parent or guardian will receive a secure link on WhatsApp.' },
  { icon: 'check', title: '2. They approve your account', body: 'They’ll review a few details and confirm consent.', done: true },
  { icon: 'person', title: '3. You can start learning', body: 'Once approved, you’ll get a notification and can log in.' },
];
const FOR_PARENTS = ['Quick and easy approval (takes less than 2 minutes)', 'Control what your child can access', 'Keep your child safe online', 'Receive important updates about their learning', 'You can change permissions anytime'] as const;

function useConsentForm(c: Consent) {
  const [channel, setChannel] = useState<Channel>('whatsapp');
  const [contact, setContact] = useState('');
  const [message, setMessage] = useState(c.defaultMessage);
  const [sent, setSent] = useState<string | null>(null);
  const send = () => {
    const to = contact.trim();
    if (to === '') {
      setSent(null);
      return;
    }
    const where = CHANNELS.find((x) => x.key === channel)?.title ?? '';
    setSent(`Link sent to ${channel === 'email' ? to : `${c.dialCode} ${to}`} by ${where}. It works for ${c.expiresDays} days.`);
  };
  return { channel, setChannel, contact, setContact, message, setMessage, sent, send };
}
type Form = ReturnType<typeof useConsentForm>;

function Heading({ c, phone = false }: { c: Consent; phone?: boolean }) {
  // On a laptop the heading sits in a card of a fixed height, two lines deep: it keeps the size that fits there.
  const titleType = usePageTitle();
  return (
    <>
      <View style={styles.headRow}>
        <Image decorative source={c.art.header} style={phone ? styles.headIconP : styles.headIcon} />
        <Text style={[styles.eyebrow, phone && styles.eyebrowP]}>GUARDIAN CONSENT REQUIRED</Text>
      </View>
      <Text style={[styles.title, phone && styles.titleP, phone && titleType]} {...PAGE_TITLE}>
        {phone ? 'Let’s get your parent\nor guardian’s permission' : 'Let’s get your parent or guardian’s\npermission'}
      </Text>
      <Text style={[styles.body, phone && styles.bodyP]}>{`Because you’re under the age of digital majority in ${c.country}, we need a parent or guardian to confirm your account.${phone ? '' : ' We’ll send them a verification link.'}`}</Text>
    </>
  );
}

function SendBlock({ c, f, phone = false }: { c: Consent; f: Form; phone?: boolean }) {
  return (
    <>
      <Text style={[styles.h, phone && styles.hP]}>{phone ? 'Send a verification link' : 'Send a verification link to your parent or guardian'}</Text>
      <Text style={[styles.hSub, phone && styles.hSubP]}>Choose how you’d like to send the verification link. They’ll receive a secure link to approve your account.</Text>
      <View style={styles.gap16}>
        <ChannelPicker c={c} value={f.channel} onChange={f.setChannel} phone={phone} />
        <ContactField c={c} channel={f.channel} value={f.contact} onChange={f.setContact} phone={phone} />
        <MessageBox value={f.message} onChange={f.setMessage} phone={phone} />
        {f.sent ? (
          <Text style={styles.sent} accessibilityLiveRegion="polite">
            {f.sent}
          </Text>
        ) : null}
      </View>
    </>
  );
}

function SendButton({ f, style }: { f: Form; style: object }) {
  const ready = f.contact.trim() !== '';
  return (
    <Pressable style={[styles.send, style, !ready && styles.sendOff]} onPress={f.send} disabled={!ready} accessibilityRole="button" accessibilityState={{ disabled: !ready }}>
      <Icon name="send" size={18} color={Brand.surface} />
      <Text style={styles.sendText}>{f.sent ? 'Send Again' : 'Send Verification Link'}</Text>
    </Pressable>
  );
}

function Desktop({ c, f }: { c: Consent; f: Form }) {
  return (
    <FitScale refWidth={REF_W} refHeight={REF_H}>
      <View style={styles.bar}>
        <AuthTopBar width={1142} />
      </View>
      <View style={styles.page} />
      <View style={styles.steps}>
        <FlowSteps steps={CONSENT_STEPS} lineWidth={26} />
      </View>
      <View style={styles.panel}>
        <Image source={c.art.panel} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel="A smiling learner in school uniform" />
        <View style={styles.promises}>
          {c.promises.map((p, i) => (
            <View key={p.title} style={[styles.promise, i > 0 && styles.promiseRule]}>
              <Icon name={p.icon} size={34} color={Brand.surface} />
              <Text style={styles.promiseTitle}>{p.title}</Text>
              <Text style={styles.promiseBody}>{p.body}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={[styles.card, styles.introCard]}>
        <Heading c={c} />
        <View style={styles.whyWrap}>
          <WhyBox />
        </View>
      </View>
      <View style={[styles.card, styles.sendCard]}>
        <SendBlock c={c} f={f} />
      </View>
      <Pressable style={styles.back} onPress={() => (router.canGoBack() ? router.back() : router.push('/get-started'))} accessibilityRole="button">
        <Text style={styles.backText}>Back</Text>
      </Pressable>
      <SendButton f={f} style={styles.sendDesk} />

      <View style={[styles.card, styles.nextCard]}>
        <Text style={styles.sideTitle}>What happens next?</Text>
        {NEXT.map((n, i) => (
          <View key={n.title} style={styles.nextRow}>
            <View style={styles.nextIconCol}>
              <View style={[styles.nextIcon, n.done && styles.nextIconDone]}>
                <Icon name={n.icon} size={18} color={n.done ? Brand.surface : Brand.blue} />
              </View>
              {i < NEXT.length - 1 ? <View style={styles.nextLine} /> : null}
            </View>
            <View style={styles.flex}>
              <Text style={styles.nextTitle}>{n.title}</Text>
              <Text style={styles.nextBody}>{n.body}</Text>
            </View>
          </View>
        ))}
        <View style={styles.expiry}>
          <Icon name="lock" size={20} color={Maple.successText} />
          <Text style={styles.expiryText}>{`The link expires in ${c.expiresDays} days for security. Your parent can always approve later from their own device.`}</Text>
        </View>
      </View>
      <View style={[styles.card, styles.parentsCard]}>
        <Text style={styles.sideTitle}>For Parents & Guardians</Text>
        {FOR_PARENTS.map((t) => (
          <View key={t} style={styles.check}>
            <Icon name="check" size={18} color={Maple.successText} />
            <Text style={styles.checkText}>{t}</Text>
          </View>
        ))}
      </View>
    </FitScale>
  );
}

function Phone({ c, f }: { c: Consent; f: Form }) {
  return (
    <>
      <AuthPhoneTop />
      <PageScroll contentContainerStyle={styles.phone} keyboardShouldPersistTaps="handled">
        <FlowSteps steps={CONSENT_STEPS} phone />
        <Heading c={c} phone />
        <WhyBox phone />
        <SendBlock c={c} f={f} phone />
        <SendButton f={f} style={styles.sendP} />
      </PageScroll>
    </>
  );
}

// ---- a real build: the learner's request on the API, sent by email only ----

/** The pictures the real page draws, stored with the site's (site_assets, by the design seed). */
const picture = (key: string) => ({ uri: `${API_URL}/api/v1/site/assets/consent/${key}` });
const LIVE_NEXT: readonly { icon: IconName; title: string; body: string }[] = [
  { icon: 'mail', title: '1. We email them a link', body: 'Your parent or guardian gets a private link by email.' },
  { icon: 'check', title: '2. They agree', body: 'They open the link, give their name and agree. No account is needed.' },
  { icon: 'person', title: '3. You can start learning', body: 'Once they agree, sign in and your account is open.' },
];
const LIVE_FOR_PARENTS = ['Answer in a minute, from any device', 'No account or password needed', 'The link works once and lasts 7 days', 'Say no and the account stays closed'] as const;
const LIVE_PROMISES: readonly { icon: IconName; title: string; body: string }[] = [
  { icon: 'shield', title: 'We keep learners safe', body: 'A parent or guardian agrees before a learner under 18 can start.' },
  { icon: 'people', title: 'They decide', body: 'Your parent or guardian agrees or says no from the link.' },
  { icon: 'lock', title: 'A private link', body: 'Only your parent or guardian gets it, and it works once.' },
];
const DEFAULT_NOTE = "Hi! I'm creating my Maple account for online learning. Please approve it so I can start learning.";

const untilDay = (at?: string) => (at ? new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
/** Where the newest request stands, in the learner's words. */
function standing(c: ConsentStatus): string | null {
  if (c.status === 'pending') return `We sent a link to ${c.sent_to ?? 'your parent or guardian'}. It works until ${untilDay(c.expires_at)}.`;
  if (c.status === 'declined') return 'Your parent or guardian said no. You can ask them again, or ask another parent or guardian.';
  if (c.status === 'expired') return 'Your last link expired before they answered. Send a new one.';
  return null;
}

function LiveAsk({ consent, phone }: { consent: ConsentStatus; phone: boolean }) {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState(DEFAULT_NOTE);
  const [sent, setSent] = useState<string | null>(null);
  const ask = useAskGuardian();
  const send = async () => {
    const made = await ask.submit({ email: email.trim(), message: message.trim() });
    if (made.status === 'done') setSent(`We sent a link to ${made.value.sent_to ?? email.trim()}. It works until ${untilDay(made.value.expires_at)}.`);
  };
  const note = sent ?? standing(consent);
  const again = sent !== null || consent.status === 'pending';
  return (
    <View style={styles.gap16}>
      <Text style={[styles.h, phone && styles.hP]}>Send a link to your parent or guardian</Text>
      <Text style={[styles.hSub, phone && styles.hSubP]}>We’ll email them a private link to agree to your account.</Text>
      {note ? (
        <Text style={styles.sent} accessibilityLiveRegion="polite">
          {note}
        </Text>
      ) : null}
      <Field label="Parent or guardian’s email address" placeholder="parent@example.com" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      <MessageBox value={message} onChange={setMessage} phone={phone} />
      {ask.error ? <Text style={styles.error}>{ask.error.message}</Text> : null}
      <Button label={again ? 'Send again' : 'Send verification link'} icon="send" onPress={send} busy={ask.busy} disabled={email.trim() === ''} />
    </View>
  );
}

/** What the middle of the page holds: the form, or why there is none. */
function LiveSend({ phone }: { phone: boolean }) {
  const { status, signOut } = useAuth();
  const signedIn = status === 'signedIn';
  const state = useConsentStatus(signedIn);
  if (!signedIn)
    return <EmptyState icon="lock" title="Sign in to ask your parent or guardian" body="Sign in with the account you made, and we’ll help you send them a link." action={<Button label="Sign in" onPress={() => router.replace('/sign-in')} />} />;
  if (state.status === 'loading') return <Loading label="Loading your request" />;
  if (state.status === 'failed')
    return <EmptyState icon="alert" title="Your request didn’t load" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={state.retry} />} />;
  if (state.consent.status === 'approved' || state.consent.status === 'not_required')
    return <EmptyState icon="check" title="Your account is open" body="You don’t need to ask anyone. Go ahead and start learning." action={<Button label="Go to Maple" onPress={() => router.replace('/')} />} />;
  return (
    <>
      <LiveAsk consent={state.consent} phone={phone} />
      <Button label="Sign out" variant="ghost" compact onPress={() => void signOut()} />
    </>
  );
}

function LiveHeading({ phone }: { phone: boolean }) {
  const titleType = usePageTitle();
  return (
    <>
      <View style={styles.headRow}>
        <Image decorative source={picture('header.png')} style={phone ? styles.headIconP : styles.headIcon} />
        <Text style={[styles.eyebrow, phone && styles.eyebrowP]}>GUARDIAN CONSENT REQUIRED</Text>
      </View>
      <Text style={[styles.title, phone && styles.titleP, phone && titleType]} {...PAGE_TITLE}>
        Let’s get your parent or guardian’s permission
      </Text>
      <Text style={[styles.body, phone && styles.bodyP]}>Because you’re under 18, a parent or guardian needs to agree before you can use Maple. We’ll email them a link.</Text>
    </>
  );
}

function LiveSide() {
  return (
    <>
      <View style={styles.liveCard}>
        <Text style={styles.sideTitle}>What happens next?</Text>
        {LIVE_NEXT.map((n) => (
          <View key={n.title} style={styles.nextRow}>
            <View style={styles.nextIcon}>
              <Icon name={n.icon} size={18} color={Brand.blue} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.nextTitle}>{n.title}</Text>
              <Text style={styles.nextBody}>{n.body}</Text>
            </View>
          </View>
        ))}
      </View>
      <View style={[styles.liveCard, styles.gapChecks]}>
        <Text style={styles.sideTitle}>For Parents & Guardians</Text>
        {LIVE_FOR_PARENTS.map((t) => (
          <View key={t} style={styles.check}>
            <Icon name="check" size={18} color={Maple.successText} />
            <Text style={styles.checkText}>{t}</Text>
          </View>
        ))}
      </View>
    </>
  );
}

function LivePanel() {
  return (
    <View style={styles.livePanel}>
      <Image source={picture('panel.jpg')} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel="A smiling learner in school uniform" />
      <View style={styles.livePromises}>
        {LIVE_PROMISES.map((p, i) => (
          <View key={p.title} style={[styles.promise, i > 0 && styles.promiseRule]}>
            <Icon name={p.icon} size={30} color={Brand.surface} />
            <Text style={styles.promiseTitle}>{p.title}</Text>
            <Text style={styles.promiseBody}>{p.body}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** A real build: the signed-in learner's request to a guardian, on the API, in the reference's layout. */
function LiveGuardianConsent() {
  const { width } = useWindowDimensions();
  const desktop = width >= DESKTOP_MIN;
  return (
    <LightOnly>
      <SafeAreaView style={desktop ? styles.sky : styles.phoneSafe} edges={['top', 'left', 'right']}>
        {desktop ? null : <AuthPhoneTop />}
        <PageScroll contentContainerStyle={desktop ? styles.liveDesk : styles.phone} keyboardShouldPersistTaps="handled">
          {desktop ? <AuthTopBar width={Math.min(LIVE_MAX, width - 36)} /> : null}
          <View style={desktop ? styles.liveRow : styles.liveStack}>
            {desktop ? <LivePanel /> : null}
            <View style={desktop ? styles.liveMain : styles.liveStack}>
              <View style={[styles.liveCard, !desktop && styles.liveCardP]}>
                <LiveHeading phone={!desktop} />
                <View style={styles.whyWrap}>
                  <WhyBox phone={!desktop} />
                </View>
              </View>
              <View style={[styles.liveCard, !desktop && styles.liveCardP]}>
                <LiveSend phone={!desktop} />
              </View>
            </View>
            {desktop ? (
              <View style={styles.liveSide}>
                <LiveSide />
              </View>
            ) : null}
          </View>
        </PageScroll>
      </SafeAreaView>
    </LightOnly>
  );
}

/**
 * Inventory 4: a young learner asks a parent or guardian to approve their account (age gate), built to its
 * reference. A design build draws the sample (WhatsApp, email or SMS); a real build asks by email on the API,
 * since Maple has no WhatsApp or SMS sender.
 */
export default function GuardianConsentScreen() {
  const mock = useMemo(() => mockData(), []);
  const { width } = useWindowDimensions();
  if (!mock) return <LiveGuardianConsent />;
  return <ConsentScreen c={mock.publicPages.guardianConsent} desktop={width >= DESKTOP_MIN} />;
}

function ConsentScreen({ c, desktop }: { c: Consent; desktop: boolean }) {
  const f = useConsentForm(c);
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
  gap16: { gap: 16, marginTop: 16 },
  sky: { flex: 1, backgroundColor: AUTH_SKY },
  bar: { position: 'absolute', left: 18, top: 5 },
  page: { position: 'absolute', left: 18, top: 72, width: 1142, height: 921, backgroundColor: Maple.canvas, borderBottomLeftRadius: 14, borderBottomRightRadius: 14 },
  steps: { position: 'absolute', left: 66, top: 88 },
  panel: { position: 'absolute', left: 18, top: 142, width: 370, height: 851, overflow: 'hidden', borderBottomLeftRadius: 14 },
  promises: { position: 'absolute', left: 0, right: 0, top: 628, flexDirection: 'row' },
  promise: { flex: 1, alignItems: 'center', paddingHorizontal: 6 },
  promiseRule: { borderLeftWidth: 1, borderLeftColor: Overlay.whiteA18 },
  promiseTitle: { marginTop: 12, fontSize: 11.5, fontWeight: '700', color: Brand.surface, textAlign: 'center' },
  promiseBody: { marginTop: 8, fontSize: 9.5, lineHeight: 15, color: Maple.blueSelected, textAlign: 'center' },
  card: { position: 'absolute', borderRadius: 18, backgroundColor: Brand.surface },
  introCard: { left: 398, top: 142, width: 504, height: 305, paddingHorizontal: 17, paddingTop: 22 },
  sendCard: { left: 398, top: 460, width: 504, height: 433, paddingHorizontal: 17, paddingTop: 18 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  headIcon: { width: 54, height: 54, borderRadius: 27 },
  headIconP: { width: 42, height: 42, borderRadius: 21 },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 1.2, color: Brand.blue },
  eyebrowP: { fontSize: 9.5 },
  title: { marginTop: 10, fontSize: 28.5, lineHeight: 33, fontWeight: '700', color: Brand.ink, letterSpacing: -0.6 },
  titleP: { marginTop: 8, fontSize: 24, lineHeight: 28 },
  body: { marginTop: 10, fontSize: 13.5, lineHeight: 20, color: Maple.body },
  bodyP: { fontSize: 14, lineHeight: 19 },
  whyWrap: { marginTop: 22 },
  h: { fontSize: 18, fontWeight: '700', color: Brand.ink, letterSpacing: -0.3 },
  hP: { fontSize: 17 },
  hSub: { marginTop: 4, fontSize: 13, lineHeight: 19, color: Maple.body },
  hSubP: { fontSize: 13 },
  sent: { fontSize: 12.5, color: Maple.successText },
  back: { position: 'absolute', left: 411, top: 912, width: 121, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 7, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
  backText: { fontSize: 14.5, color: Brand.ink },
  send: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: 7, backgroundColor: Maple.blue },
  sendDesk: { position: 'absolute', left: 556, top: 912, width: 333, height: 46 },
  sendOff: { opacity: 0.55 },
  sendText: { fontSize: 15, fontWeight: '500', color: Brand.surface },
  nextCard: { left: 913, top: 142, width: 240, height: 410, paddingHorizontal: 10, paddingTop: 20 },
  parentsCard: { left: 913, top: 566, width: 240, height: 240, paddingHorizontal: 10, paddingTop: 18, gap: 11 },
  sideTitle: { fontSize: 15, fontWeight: '700', color: Brand.ink, marginBottom: 10 },
  nextRow: { flexDirection: 'row', gap: 11 },
  nextIconCol: { alignItems: 'center' },
  nextIcon: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: Maple.border, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.surface },
  nextIconDone: { backgroundColor: Maple.successText, borderColor: Maple.successText },
  nextLine: { width: 1, flex: 1, minHeight: 34, marginVertical: 4, backgroundColor: Maple.blueLine },
  nextTitle: { fontSize: 12.5, fontWeight: '600', color: Brand.ink },
  nextBody: { marginTop: 5, marginBottom: 18, fontSize: 10.5, lineHeight: 16, color: Maple.body },
  expiry: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8, padding: 12, borderRadius: 8, backgroundColor: Maple.successSoft },
  expiryText: { flex: 1, fontSize: 10, lineHeight: 15, color: Maple.navy },
  check: { flexDirection: 'row', gap: 10 },
  checkText: { flex: 1, fontSize: 11.5, lineHeight: 16, color: Maple.navy },
  phoneSafe: { flex: 1, backgroundColor: Maple.canvas },
  phone: { gap: 14, padding: 16, paddingBottom: 32 },
  sendP: { height: 50, marginTop: 4 },
  error: { fontSize: 12.5, color: Maple.errorText },
  liveDesk: { alignItems: 'center', gap: 14, padding: 18, paddingBottom: 32 },
  liveRow: { width: '100%', maxWidth: LIVE_MAX, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  liveStack: { gap: 14 },
  livePanel: { width: 370, height: 760, overflow: 'hidden', borderRadius: 14 },
  livePromises: { position: 'absolute', left: 0, right: 0, bottom: 32, flexDirection: 'row' },
  liveMain: { flex: 1, minWidth: 0, gap: 12 },
  liveSide: { width: 240, gap: 12 },
  liveCard: { borderRadius: 16, backgroundColor: Brand.surface, padding: 18 },
  liveCardP: { padding: 16 },
  gapChecks: { gap: 11 },
});
