/**
 * The parts around the teacher application (Dec 2026 references 28–32): the navy hero with the For
 * Teachers photo, the side panel (why teach on Maple and a teacher's words on the first step, then the
 * list of steps and where to get help), and the five numbered steps above the form.
 */
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image, type Picture } from '@/components/picture';
import { Tap } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay } from '@/constants/palette';
import { PAGE_TITLE } from '@/lib/fonts/type';

import { CARD_SHADOW } from '../../palette';
import { ACCENT, type Gutter } from '../../about/AboutHero';
import type { TeachersPage } from '../teachers';
import { STEPS, type StepKey } from './application';
import { IconTile, OutlineButton } from './FormParts';

const CIRCLE = 32;
const AVATAR = 64;
const RULE = 24;
const COPY_MAX = 640;

export function ApplyHero({ photo, wide, gutter }: { photo: Picture | null; wide: boolean; gutter: Gutter }) {
  return (
    <View style={[s.hero, wide && s.heroWide]}>
      <LinearGradient colors={[Maple.navyDeep, Maple.navyDeep, Maple.blue]} locations={[0, 0.55, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {photo && wide ? (
        <View style={s.photo}>
          <Image decorative source={photo} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" />
          <LinearGradient colors={[Maple.navyDeep, Overlay.tint0B1A3FA0]} start={{ x: 0, y: 0.5 }} end={{ x: 0.35, y: 0.5 }} style={StyleSheet.absoluteFill} />
        </View>
      ) : null}
      <View style={[s.heroCopy, { paddingLeft: gutter.left, paddingRight: gutter.right }]}>
        <View style={s.eyebrow}>
          <View style={s.dash} />
          <Text style={s.eyebrowText}>FOR TEACHERS</Text>
        </View>
        <Text style={wide ? s.title : s.titlePhone} {...PAGE_TITLE}>
          Apply to Teach on Maple
        </Text>
        <Text style={wide ? s.sub : s.subPhone}>Join a global platform to teach live classes, sell your courses, reach more learners and earn a reliable income.</Text>
      </View>
    </View>
  );
}

/** Step 1's side: the For Teachers page's reasons and, when Maple stored them, a teacher's words. */
export function WhyPanel({ page }: { page: TeachersPage }) {
  const q = page.testimonial;
  return (
    <View style={s.side}>
      <Text style={s.sideTitle} accessibilityRole="header">
        {page.why.title}
      </Text>
      {page.why.items.map((item) => (
        <View key={item.title} style={s.reason}>
          <IconTile icon={item.icon} size={ControlHeight.large + Space.xs} />
          <View style={s.grow}>
            <Text style={s.reasonTitle}>{item.title}</Text>
            <Text style={s.reasonBody}>{item.body}</Text>
          </View>
        </View>
      ))}
      {q ? (
        <View style={s.quote}>
          <Text style={s.quoteText}>“{q.quote}”</Text>
          <View style={s.byline}>
            {q.photo ? <Image source={q.photo} accessibilityLabel={q.name} style={s.avatar} contentFit="cover" /> : null}
            <View style={s.grow}>
              <Text style={s.reasonTitle}>{q.name}</Text>
              {q.role ? <Text style={s.reasonBody}>{q.role}</Text> : null}
              {q.verified ? (
                <View style={s.verified}>
                  <Icon name="verified" size={IconSize.inline} color={Maple.blue} />
                  <Text style={s.verifiedText}>Verified Teacher</Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Circle({ n, done, on }: { n: number; done: boolean; on: boolean }) {
  return (
    <View style={[s.circle, done && s.circleDone, on && s.circleOn]}>
      {done && !on ? <Icon name="check" size={IconSize.inline} color={Maple.white} /> : <Text style={[s.circleText, (on || done) && s.circleTextOn]}>{n}</Text>}
    </View>
  );
}

interface StepNavProps {
  step: StepKey;
  done: (key: StepKey) => boolean;
  go: (key: StepKey) => void;
}

/** Steps 2–5's side: the list of steps, then where to get help. */
export function StepsPanel({ step, done, go }: StepNavProps) {
  return (
    <View style={s.side}>
      <Text style={s.sideTitle} accessibilityRole="header">
        Teaching Application
      </Text>
      {STEPS.map((st, i) => {
        const on = st.key === step;
        return (
          <Tap key={st.key} label={`${st.title}, step ${i + 1} of 5`} selected={on} onPress={() => go(st.key)} style={[s.listStep, on && s.listStepOn]} hoverStyle={s.listStepHover}>
            <Circle n={i + 1} done={done(st.key)} on={on} />
            <View style={s.grow}>
              <Text style={s.reasonTitle}>{st.title}</Text>
              <Text style={s.reasonBody}>{st.sub}</Text>
            </View>
          </Tap>
        );
      })}
      <HelpCard />
    </View>
  );
}

export function HelpCard() {
  return (
    <View style={s.help}>
      <IconTile icon="cap" />
      <Text style={s.helpTitle}>Need Help?</Text>
      <Text style={s.reasonBody}>Have a question about the application? Get in touch with our team.</Text>
      <OutlineButton label="Contact Support" icon="chat" onPress={() => router.push('/help')} stretch />
    </View>
  );
}

/** The five numbered steps above the form; each opens its step. On a phone only the circles show. */
export function Stepper({ step, done, go, wide }: StepNavProps & { wide: boolean }) {
  const at = STEPS.findIndex((st) => st.key === step);
  return (
    <View style={s.stepper}>
      <View style={s.stepperRow}>
        {STEPS.map((st, i) => {
          const on = i === at;
          return (
            <View key={st.key} style={s.stepCell}>
              {i > 0 ? <View style={[s.line, s.lineLeft, (done(STEPS[i - 1].key) || i <= at) && s.lineOn]} /> : null}
              {i < STEPS.length - 1 ? <View style={[s.line, s.lineRight, (done(st.key) || i < at) && s.lineOn]} /> : null}
              <Tap label={`Go to ${st.title}`} selected={on} onPress={() => go(st.key)} style={s.stepTap}>
                <Circle n={i + 1} done={done(st.key)} on={on} />
                {wide ? <Text style={[s.stepLabel, on && s.stepLabelOn]}>{st.title}</Text> : null}
              </Tap>
            </View>
          );
        })}
      </View>
      {wide ? null : (
        <Text style={s.stepNow}>
          Step {at + 1} of {STEPS.length}: {STEPS[at].title}
        </Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  hero: { overflow: 'hidden', backgroundColor: Maple.navyDeep, paddingTop: Space.xxl, paddingBottom: Space.huge + Space.xxl },
  heroWide: { paddingTop: Space.huge, paddingBottom: Space.huge * 2 + Space.xl },
  photo: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '50%' },
  heroCopy: { gap: Space.sm },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  dash: { width: RULE, height: 3, borderRadius: Radii.pill, backgroundColor: ACCENT },
  eyebrowText: { ...TypeScale.eyebrow, color: Maple.white },
  title: { ...TypeScale.displayTitle, color: Maple.white, maxWidth: COPY_MAX },
  titlePhone: { ...TypeScale.displayTitlePhone, color: Maple.white },
  sub: { ...TypeScale.lead, color: Maple.onBlueMuted, maxWidth: COPY_MAX },
  subPhone: { ...TypeScale.body, color: Maple.onBlueMuted },
  side: { gap: Space.lg, padding: Space.xl, borderRadius: Radii.panel, backgroundColor: Maple.surface, ...CARD_SHADOW },
  sideTitle: { ...TypeScale.sectionTitle, color: Maple.navy },
  reason: { flexDirection: 'row', gap: Space.md, alignItems: 'flex-start' },
  reasonTitle: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  reasonBody: { ...TypeScale.meta, color: Maple.secondary },
  quote: { gap: Space.md, padding: Space.lg, borderRadius: Radii.card, backgroundColor: Maple.blueSoft, borderTopWidth: 1, borderTopColor: Maple.border },
  quoteText: { ...TypeScale.bodySecondary, fontStyle: 'italic', color: Maple.navy },
  byline: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: Radii.pill },
  verified: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: Space.xxs, marginTop: Space.xxs, paddingHorizontal: Space.xs, borderRadius: Radii.control, backgroundColor: Maple.surface },
  verifiedText: { ...TypeScale.meta, color: Maple.blueText },
  listStep: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.sm, borderRadius: Radii.card },
  listStepOn: { backgroundColor: Maple.blueSoft },
  listStepHover: { backgroundColor: Maple.subtle },
  help: { gap: Space.sm, padding: Space.lg, borderRadius: Radii.card, backgroundColor: Maple.canvas },
  helpTitle: { ...TypeScale.sectionTitle, color: Maple.navy },
  circle: { width: CIRCLE, height: CIRCLE, borderRadius: Radii.pill, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, alignItems: 'center', justifyContent: 'center' },
  circleDone: { backgroundColor: Maple.success, borderColor: Maple.success },
  circleOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },
  circleText: { ...TypeScale.label, fontWeight: '700', color: Maple.secondary },
  circleTextOn: { color: Maple.white },
  stepper: { gap: Space.xs },
  stepperRow: { flexDirection: 'row' },
  stepCell: { flex: 1, alignItems: 'center' },
  line: { position: 'absolute', top: CIRCLE / 2, height: 2, backgroundColor: Maple.border },
  lineLeft: { left: 0, right: '50%' },
  lineRight: { left: '50%', right: 0 },
  lineOn: { backgroundColor: Maple.success },
  stepTap: { alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.xs, borderRadius: Radii.control },
  stepLabel: { ...TypeScale.label, color: Maple.body, textAlign: 'center', paddingHorizontal: Space.sm, borderRadius: Radii.control },
  stepLabelOn: { fontWeight: '700', color: Maple.blueText, backgroundColor: Maple.blueSoft },
  stepNow: { ...TypeScale.label, fontWeight: '600', color: Maple.navy, textAlign: 'center' },
});
