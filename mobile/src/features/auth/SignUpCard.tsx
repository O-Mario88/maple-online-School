import { Image } from '@/components/picture';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Brand } from '@/features/public/palette';
import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { useSubmit } from '@/lib/api/use-submit';
import { openAfterSignIn } from '@/lib/auth/after-sign-in';
import { claimLinkFor, cleanClaimCode } from '@/lib/auth/claim-code';
import { apiRole, newAccountProblems, parseDob, roleFromLink, SIGN_UP_FIELDS, type SignUpField, type SignUpProblems, type SignUpRole } from '@/lib/auth/signup';
import { useSignupJourney } from '@/lib/auth/signup-journey';
import type { IconName } from '@/lib/icons';
import { MOCK_DATA } from '@/lib/mock';
import type { MockData } from '@/mock';
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { PageTitle } from '@/components/ui';

type Art = MockData['publicPages']['signUpArt'];
type RegisterBody = components['schemas']['SignUpInput'];

const INK = Maple.navy;
const BODY = Maple.body;
const BLUE = Maple.blue;

const ROLES: readonly { key: SignUpRole; title: string; sub: string; icon: IconName; tint: string; fill: string }[] = [
  { key: 'learner', title: 'Learner', sub: 'Student account', icon: 'cap', tint: Maple.blue, fill: Maple.blueSoft },
  { key: 'parent', title: 'Parent', sub: 'Manage your child', icon: 'people', tint: Palette.pink500c, fill: Palette.pink50b },
  { key: 'teacher', title: 'Teacher', sub: 'Teach and assign', icon: 'person', tint: Maple.successText, fill: Maple.successSoft },
  { key: 'school', title: 'School', sub: 'Institution account', icon: 'school', tint: Palette.orange500b, fill: Maple.warningSoft },
];
/** The classes Maple teaches: Primary 4 to Senior 6, with no Nursery to Primary 3 (docs/curriculum-ncdc.md, N1). */
const GRADES = ['Primary 4', 'Primary 5', 'Primary 6', 'Primary 7', 'Senior 1', 'Senior 2', 'Senior 3', 'Senior 4', 'Senior 5', 'Senior 6'];
const SOCIAL = [
  { key: 'google', label: 'Google' },
  { key: 'apple', label: 'Apple' },
  { key: 'microsoft', label: 'Microsoft' },
] as const;
const TRUST: readonly { key: string; title: string; body: string; icon: IconName; tint: string }[] = [
  { key: 'shield', title: 'Safe & Secure', body: 'Your data is protected', icon: 'shield', tint: Maple.blue },
  { key: 'people', title: 'Child Friendly', body: 'A safe learning space', icon: 'people', tint: Maple.blue },
  { key: 'heart', title: 'Built for Schools', body: 'Made for schools and families in East Africa', icon: 'heart', tint: Palette.pink500c },
];
/** Accounts are created for Uganda until the form asks for a country. */
const COUNTRY = 'UG';

/** Formats typed digits as DD / MM / YYYY. */
const maskDob = (t: string) => {
  const d = t.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join(' / ');
};

/** A reference icon on design builds, a drawn icon everywhere else. */
function Glyph({ art, k, size, icon, tint, fill }: { art?: Art; k: string; size: number; icon: IconName; tint: string; fill?: string }) {
  const photo = art?.[k];
  if (photo) return <Image decorative source={photo} style={{ width: size, height: size }} contentFit="contain" />;
  return (
    <View style={[styles.glyph, { width: size, height: size, borderRadius: size / 2, backgroundColor: fill ?? 'transparent' }]}>
      <Icon name={icon} size={size * 0.55} color={tint} />
    </View>
  );
}

const errorId = (field: SignUpField) => `sign-up-${field}-error`;

/** What marks a field wrong and ties it to its message: for a browser's screen reader, and as a hint on a phone. */
function invalid(field: SignUpField, problems: SignUpProblems) {
  const why = problems[field];
  return why ? { 'aria-invalid': true, 'aria-describedby': errorId(field), accessibilityHint: why } : {};
}

/** Why a field won't do, straight under it. */
function FieldError({ field, problems }: { field: SignUpField; problems: SignUpProblems }) {
  const why = problems[field];
  return why ? (
    <Text nativeID={errorId(field)} style={styles.fieldError}>
      {why}
    </Text>
  ) : null;
}

function Field({ label, icon, children, phone, half = false, field, problems }: { label: string; icon: IconName; children: React.ReactNode; phone: boolean; half?: boolean; field: SignUpField; problems: SignUpProblems }) {
  return (
    <View style={half && !phone ? styles.flex : undefined}>
      <Text style={[styles.label, phone && styles.labelP]}>{label}</Text>
      <View style={[styles.input, phone && styles.inputP, problems[field] !== undefined && styles.inputWrong]}>
        <Icon name={icon} size={phone ? 15 : 17} color={Maple.secondary} />
        {children}
      </View>
      <FieldError field={field} problems={problems} />
    </View>
  );
}

/** The sign-up card: role, details, social sign-up, terms and the trust strip. Desktop sizes are the reference's pixels. */
export function SignUpCard({ art, phone = false }: { art?: Art; phone?: boolean }) {
  const p = phone;
  const link = useLocalSearchParams<{ role?: string; school?: string; ref?: string; code?: string }>();
  const [role, setRole] = useState<SignUpRole>(() => roleFromLink(link.role));
  const [chose, setChose] = useState(false);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [grade, setGrade] = useState('');
  const [gradeOpen, setGradeOpen] = useState(false);
  const [dob, setDob] = useState('');
  // A parent who comes from the claim page brings the code on their child's card; one without it is sent there first.
  const [claimCode, setClaimCode] = useState(() => (typeof link.code === 'string' ? cleanClaimCode(link.code) : ''));
  const [hasCard] = useState(claimCode !== '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Once Create Account has been pressed, each field says what is wrong with it until it is right.
  const [tried, setTried] = useState(false);
  const [today] = useState(() => new Date());
  const fields = useRef<Partial<Record<SignUpField, { focus: () => void } | null>>>({});
  const [soon, setSoon] = useState<string | null>(null);
  // Sign-up takes no Idempotency-Key (no one is signed in yet); the lock stops a double press sending two.
  const register = useSubmit(async (body: RegisterBody) => {
    const { data, error } = await api.POST('/api/v1/auth/register/', { body });
    if (error || !data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'Could not create the account. Please try again.');
    return data;
  });
  const busy = register.busy;
  const [done, setDone] = useState<{ email: string; pendingVerification: boolean; needsGuardian: boolean; claims: boolean } | null>(null);
  const learner = role === 'learner';
  const started = chose || [first, last, grade, dob, email, password].some(Boolean);
  const journey = useSignupJourney({ role, started, grade }, link);

  const found = newAccountProblems({ role, first, last, grade, dob, claimCode, email, password }, today);
  const problems = tried ? found : {};
  const wrong = Object.keys(problems).length > 0;

  async function submit() {
    setProblem(null);
    setTried(true);
    const firstWrong = SIGN_UP_FIELDS.find((f) => found[f]);
    if (firstWrong) return fields.current[firstWrong]?.focus();
    const accountRole = apiRole(role);
    const born = learner ? parseDob(dob, today) : null;
    const made = await register.submit({
      email: email.trim(),
      full_name: `${first.trim()} ${last.trim()}`,
      country_code: COUNTRY,
      password,
      role: accountRole,
      journey,
      ...(born && 'iso' in born ? { date_of_birth: born.iso } : {}),
      ...(role === 'parent' ? { claim_code: claimCode } : {}),
    });
    if (made.status === 'failed') return setProblem(made.error.message);
    if (made.status !== 'done') return;
    const data = made.value;
    const claims = accountRole === 'parent';
    if (claims) openAfterSignIn(claimLinkFor(claimCode));
    setDone({ claims, email: data.email, pendingVerification: accountRole === 'teacher' || accountRole === 'institution', needsGuardian: data.guardian_status === 'pending' });
  }

  if (done) {
    return (
      <View style={[styles.card, p && styles.cardP, styles.doneCard]}>
        <Icon name="mail" size={40} color={BLUE} />
        <PageTitle style={[styles.title, p && styles.titleP]}>
          Check your email
        </PageTitle>
        <Text style={[styles.sub, p && styles.subP]}>{`We sent an activation link to ${done.email}. Open it to finish, then sign in.`}</Text>
        {done.pendingVerification ? (
          <Text style={[styles.sub, p && styles.subP]}>Your account is pending Maple verification before you can post, create a school or invite members.</Text>
        ) : null}
        {done.claims ? (
          <Text style={[styles.sub, p && styles.subP]}>Keep your child’s card. Once you’ve signed in, you can link your child with its code.</Text>
        ) : null}
        {done.needsGuardian ? (
          <Text style={[styles.sub, p && styles.subP]}>Because you’re under 18, a parent or guardian needs to agree before you can start. When you sign in, we’ll help you send them a link.</Text>
        ) : null}
        <Pressable style={styles.primary} onPress={() => router.replace('/sign-in')} accessibilityRole="button">
          <Text style={styles.primaryText}>Go to sign in</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.card, p ? styles.cardP : wrong && styles.cardWrong]}>
      <PageTitle style={[styles.title, p && styles.titleP]}>
        Create Your Account
      </PageTitle>
      <Text style={[styles.sub, p && styles.subP]}>Start your learning journey on Maple today.</Text>

      <View style={[styles.roles, p && styles.rolesP]} accessibilityRole="radiogroup">
        {ROLES.map((r) => {
          const on = role === r.key;
          return (
            <Pressable
              key={r.key}
              style={[styles.role, p && styles.roleP, { backgroundColor: on ? Maple.blueSoft : r.fill }, on && styles.roleOn]}
              onPress={() => {
                setRole(r.key);
                setChose(true);
                setProblem(null);
                setTried(false);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${r.title}: ${r.sub}`}>
              <Glyph art={art} k={r.key} size={p ? 30 : 41} icon={r.icon} tint={r.tint} fill={Maple.surface} />
              <Text style={[styles.roleTitle, p && styles.roleTitleP]}>{r.title}</Text>
              <Text style={[styles.roleSub, p && styles.roleSubP]}>{r.sub}</Text>
            </Pressable>
          );
        })}
      </View>

      {role === 'parent' && !hasCard ? (
        <View style={[styles.parent, p && styles.parentP]}>
          <Icon name="people" size={26} color={Palette.pink500c} />
          <Text style={styles.parentTitle}>Parents join through their child</Text>
          <Text style={styles.parentText}>Ask your child’s school for their claim code, or scan the QR code on the school letter. Claiming your child creates your parent account and links you to their reports and fees.</Text>
          <Pressable style={styles.primary} onPress={() => router.push('/claim-child')} accessibilityRole="button">
            <Text style={styles.primaryText}>Claim your child</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={[styles.pair, p && styles.pairP]}>
            <Field half label="First Name" field="first" problems={problems} icon="person" phone={p}>
              <TextInput ref={(el) => void (fields.current.first = el)} {...invalid('first', problems)} style={styles.text} value={first} onChangeText={setFirst} placeholder="Enter your first name" placeholderTextColor={Maple.faint} autoComplete="given-name" maxLength={120} accessibilityLabel="First name" />
            </Field>
            <Field half label="Last Name" field="last" problems={problems} icon="person" phone={p}>
              <TextInput ref={(el) => void (fields.current.last = el)} {...invalid('last', problems)} style={styles.text} value={last} onChangeText={setLast} placeholder="Enter your last name" placeholderTextColor={Maple.faint} autoComplete="family-name" maxLength={120} accessibilityLabel="Last name" />
            </Field>
          </View>
          {learner ? (
            <View style={[styles.pair, p && styles.pairP, styles.zTop]}>
              <View style={[!p && styles.flex, styles.zTop]}>
                <Text style={[styles.label, p && styles.labelP]}>Class / Grade</Text>
                <Pressable ref={(el) => void (fields.current.grade = el)} {...invalid('grade', problems)} style={[styles.input, p && styles.inputP, problems.grade !== undefined && styles.inputWrong]} onPress={() => setGradeOpen(!gradeOpen)} accessibilityRole="button" accessibilityState={{ expanded: gradeOpen }}>
                  <Icon name="book" size={p ? 15 : 17} color={Maple.secondary} />
                  <Text style={[styles.text, styles.choice, !grade && styles.placeholder]}>{grade || 'Select your class/grade'}</Text>
                  <Icon name="chevronDown" size={14} color={INK} />
                </Pressable>
                <FieldError field="grade" problems={problems} />
                {gradeOpen ? (
                  <View style={[styles.menu, p && styles.menuP]}>
                    {GRADES.map((g) => (
                      <Pressable
                        key={g}
                        style={styles.menuItem}
                        onPress={() => {
                          setGrade(g);
                          setGradeOpen(false);
                        }}
                        accessibilityRole="menuitem">
                        <Text style={[styles.menuText, g === grade && styles.menuOn]}>{g}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
              <Field half label="Date of Birth" field="dob" problems={problems} icon="calendar" phone={p}>
                <TextInput ref={(el) => void (fields.current.dob = el)} {...invalid('dob', problems)} style={styles.text} value={dob} onChangeText={(t) => setDob(maskDob(t))} placeholder="DD / MM / YYYY" placeholderTextColor={Maple.faint} keyboardType="number-pad" maxLength={14} accessibilityLabel="Date of birth, day month year" />
              </Field>
            </View>
          ) : null}
          {role === 'parent' ? (
            <Field label="Claim Code" field="claimCode" problems={problems} icon="lock" phone={p}>
              <TextInput ref={(el) => void (fields.current.claimCode = el)} {...invalid('claimCode', problems)} style={styles.text} value={claimCode} onChangeText={(t) => setClaimCode(cleanClaimCode(t))} placeholder="From your child’s Parent Claim card" placeholderTextColor={Maple.faint} autoCapitalize="characters" autoCorrect={false} accessibilityLabel="Claim code" />
            </Field>
          ) : null}
          <Field label="Email Address" field="email" problems={problems} icon="mail" phone={p}>
            <TextInput ref={(el) => void (fields.current.email = el)} {...invalid('email', problems)} style={styles.text} value={email} onChangeText={setEmail} placeholder="Enter your email address" placeholderTextColor={Maple.faint} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" accessibilityLabel="Email address" />
          </Field>
          <Field label="Create Password" field="password" problems={problems} icon="lock" phone={p}>
            <TextInput ref={(el) => void (fields.current.password = el)} {...invalid('password', problems)} style={styles.text} value={password} onChangeText={setPassword} placeholder="Create a strong password" placeholderTextColor={Maple.faint} secureTextEntry={!show} autoComplete="new-password" textContentType="newPassword" onSubmitEditing={submit} accessibilityLabel="Create password" />
            <Pressable onPress={() => setShow(!show)} accessibilityRole="button" accessibilityLabel={show ? 'Hide password' : 'Show password'} hitSlop={8}>
              <Icon name={show ? 'eyeOff' : 'eye'} size={17} color={Maple.secondary} />
            </Pressable>
          </Field>
          {problem ? (
            <Text style={styles.problem} accessibilityLiveRegion="polite">
              {problem}
            </Text>
          ) : null}
          <Pressable style={[styles.create, p && styles.createP, busy && styles.busy]} onPress={submit} disabled={busy} accessibilityRole="button">
            <Text style={[styles.createText, p && styles.createTextP]}>{busy ? 'Creating your account…' : 'Create Account'}</Text>
          </Pressable>
        </>
      )}

      {/* Social sign-up exists only in the design; real builds show just the email form (T-07, SP-011). */}
      {MOCK_DATA ? (
        <>
          <View style={styles.or}>
            <View style={styles.orLine} />
            <Text style={[styles.orText, p && styles.orTextP]}>or sign up with</Text>
            <View style={styles.orLine} />
          </View>
          <View style={[styles.socials, p && styles.socialsP]}>
            {SOCIAL.map((x) => (
              <Pressable key={x.key} style={[styles.social, p && styles.socialP]} onPress={() => setSoon(`Sign-up with ${x.label} is coming soon. Use your email for now.`)} accessibilityRole="button" accessibilityLabel={`Sign up with ${x.label}`}>
                <Glyph art={art} k={x.key} size={p ? 18 : 24} icon={x.key === 'apple' ? 'person' : 'globe'} tint={INK} />
                <Text style={[styles.socialText, p && styles.socialTextP]}>{x.label}</Text>
              </Pressable>
            ))}
          </View>
          {soon ? (
            <Text style={styles.soon} accessibilityLiveRegion="polite">
              {soon}
            </Text>
          ) : null}
        </>
      ) : null}
      <Text style={[styles.terms, p && styles.termsP]}>
        {'By creating an account, you agree to our '}
        <Text style={styles.link} onPress={() => router.push('/terms')} accessibilityRole="link">
          Terms of Service
        </Text>
        {' and '}
        <Text style={styles.link} onPress={() => router.push('/privacy')} accessibilityRole="link">
          Privacy Policy
        </Text>
        .
      </Text>
      {p ? (
        <Pressable style={styles.signIn} onPress={() => router.replace('/sign-in')} accessibilityRole="link">
          <Text style={styles.signInText}>
            {'Already have an account? '}
            <Text style={styles.link}>Sign In</Text>
          </Text>
        </Pressable>
      ) : (
        <View style={styles.trust}>
          {TRUST.map((t, i) => (
            <View key={t.key} style={[styles.trustItem, i > 0 && styles.trustRule]}>
              <Glyph art={art} k={t.key} size={28} icon={t.icon} tint={t.tint} />
              <View style={styles.flex}>
                <Text style={styles.trustTitle}>{t.title}</Text>
                <Text style={styles.trustBody}>{t.body}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/** The desktop top bar's way back to sign in. */
export function SignInLink() {
  return (
    <Pressable style={styles.barLink} onPress={() => router.replace('/sign-in')} accessibilityRole="link" accessibilityLabel="Already have an account? Sign In">
      <Text style={styles.barText}>Already have an account?</Text>
      <Text style={styles.barSignIn}>Sign In</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  zTop: { zIndex: 10 },
  glyph: { alignItems: 'center', justifyContent: 'center' },
  card: { width: 547, height: 903, paddingHorizontal: 34, paddingTop: 30, borderRadius: 18, backgroundColor: Brand.surface, shadowColor: Palette.blue950j, shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 8 } },
  cardP: { width: '100%', height: 'auto', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 18, borderRadius: 16 },
  // The messages under the fields need room above the trust strip, which stays at the foot of the card.
  cardWrong: { height: 'auto', minHeight: 903, paddingBottom: 136 },
  doneCard: { justifyContent: 'center', gap: 14 },
  title: { fontSize: 33, lineHeight: 40, fontWeight: '800', color: INK, letterSpacing: -0.8 },
  titleP: { fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
  sub: { marginTop: 5, maxWidth: 440, fontSize: 16.5, lineHeight: 23, color: BODY },
  subP: { maxWidth: '100%', fontSize: 13, lineHeight: 19 },
  roles: { flexDirection: 'row', gap: 10, marginTop: 12 },
  rolesP: { flexWrap: 'wrap', gap: 8 },
  role: { width: 113, height: 99, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 8, borderWidth: 1, borderColor: Maple.disabledSurface },
  roleP: { width: '48%', height: 74, flexGrow: 1 },
  roleOn: { borderWidth: 1.5, borderColor: Maple.blue },
  roleTitle: { marginTop: 4, fontSize: 13.5, fontWeight: '700', color: INK },
  roleTitleP: { marginTop: 2, fontSize: 12 },
  roleSub: { fontSize: 11, color: BODY },
  roleSubP: { fontSize: 10 },
  pair: { flexDirection: 'row', gap: 18 },
  pairP: { flexDirection: 'column', gap: 0 },
  label: { marginTop: 18, marginBottom: 5, fontSize: 13.5, fontWeight: '600', color: INK },
  labelP: { marginTop: 12, marginBottom: 4, fontSize: 12 },
  input: { height: 41, paddingVertical: 0, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 13, borderRadius: 7, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  inputP: { height: 40, paddingVertical: 0, gap: 10 },
  inputWrong: { borderColor: Maple.error },
  fieldError: { marginTop: 4, fontSize: 12, lineHeight: 16, color: Maple.error },
  text: { flex: 1, height: 39, fontSize: 13, color: INK },
  choice: { lineHeight: 39 },
  placeholder: { color: Maple.muted },
  menu: { position: 'absolute', top: 70, left: 0, right: 0, maxHeight: 230, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, overflow: 'scroll' },
  menuP: { top: 62 },
  menuItem: { height: 28, justifyContent: 'center', paddingHorizontal: 12 },
  menuText: { fontSize: 12.5, color: INK },
  menuOn: { fontWeight: '700', color: BLUE },
  problem: { marginTop: 10, fontSize: 12.5, color: Maple.error },
  create: { height: 46, alignItems: 'center', justifyContent: 'center', marginTop: 20, borderRadius: 7, backgroundColor: Maple.blue },
  createP: { height: 42, marginTop: 16 },
  busy: { opacity: 0.7 },
  createText: { fontSize: 17, fontWeight: '600', color: Maple.surface },
  createTextP: { fontSize: 14 },
  primary: { height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: Maple.blue },
  primaryText: { fontSize: 14, fontWeight: '600', color: Maple.surface },
  secondary: { height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: Maple.blueLine },
  secondaryText: { fontSize: 14, fontWeight: '600', color: BLUE },
  parent: { gap: 10, marginTop: 20, padding: 16, borderRadius: 16, backgroundColor: Palette.pink50b },
  parentP: { marginTop: 14 },
  parentTitle: { fontSize: 15, fontWeight: '700', color: INK },
  parentText: { fontSize: 13, lineHeight: 19, color: BODY },
  or: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22 },
  orLine: { flex: 1, height: 1, backgroundColor: Maple.disabledSurface },
  orText: { fontSize: 13, color: BODY },
  orTextP: { fontSize: 11.5 },
  socials: { flexDirection: 'row', gap: 14, marginTop: 16 },
  socialsP: { gap: 8, marginTop: 12 },
  social: { flex: 1, height: 45, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: 7, borderWidth: 1, borderColor: Maple.border },
  socialP: { height: 38, gap: 6 },
  socialText: { fontSize: 14.5, fontWeight: '600', color: INK },
  socialTextP: { fontSize: 11.5 },
  soon: { marginTop: 8, fontSize: 12, color: BODY, textAlign: 'center' },
  terms: { marginTop: 20, fontSize: 13, lineHeight: 18, color: BODY, textAlign: 'center' },
  termsP: { fontSize: 11.5 },
  link: { color: BLUE, fontWeight: '500' },
  signIn: { marginTop: 14, alignItems: 'center' },
  signInText: { fontSize: 13, color: BODY },
  trust: { position: 'absolute', left: 26, right: 26, bottom: 28, height: 88, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, borderRadius: 16, backgroundColor: Maple.blueSoft },
  trustItem: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 8 },
  trustRule: { borderLeftWidth: 1, borderLeftColor: Maple.blueLine },
  trustTitle: { fontSize: 12, fontWeight: '700', color: INK },
  trustBody: { marginTop: 3, fontSize: 10.5, lineHeight: 14, color: BODY },
  barLink: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barText: { fontSize: 14, color: INK },
  barSignIn: { fontSize: 15.5, fontWeight: '700', color: BLUE },
});
