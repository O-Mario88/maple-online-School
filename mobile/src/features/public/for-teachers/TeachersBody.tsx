/**
 * The rest of the For Teachers page as the design draws it: why teach on Maple beside the steps to start
 * and a teacher's words (only when Maple stored them), then the join banner. Each part is left out when
 * Maple wrote nothing for it.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { Fragment } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';

import { CARD_SHADOW } from '../palette';
import { LinkButton } from '../about/AboutHero';
import type { TeachersPage, TeachersSection, TeachersTestimonial } from './teachers';

const TILE = 52;
const BADGE = 28;
const PHOTO = { width: 240, height: 128 } as const;
const PHONE_PHOTO_HEIGHT = 180;
const BANNER_ICON = 48;

/** Each reason's tile, in turn: Maple Blue, green, amber, then blue again. */
const TONES = [
  { ground: Maple.blueSoft, ink: Maple.blue },
  { ground: Maple.successSoft, ink: Maple.successText },
  { ground: Maple.warningSoft, ink: Maple.warningText },
  { ground: Maple.blueSelected, ink: Maple.blue },
] as const;
/** Each step's number, in turn. */
const STEP_TONES = [
  { badge: Maple.blue, ground: Maple.blueSoft },
  { badge: Maple.navy, ground: Maple.blueSelected },
  { badge: Maple.success, ground: Maple.successSoft },
] as const;

function Why({ why, wide }: { why: TeachersSection; wide: boolean }) {
  if (why.items.length === 0) return null;
  return (
    <View style={[s.why, wide && s.whyWide]}>
      <Text style={wide ? s.heading : s.headingPhone} accessibilityRole="header">
        {why.title}
      </Text>
      {why.items.map((r, i) => {
        const tone = TONES[i % TONES.length];
        return (
          <View key={r.title} style={s.reason}>
            <View style={[s.tile, { backgroundColor: tone.ground }]}>
              <Icon name={r.icon} size={IconSize.feature} color={tone.ink} />
            </View>
            <View style={s.grow}>
              <Text style={s.cardTitle}>{r.title}</Text>
              <Text style={s.cardBody}>{r.body}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Steps({ steps, wide }: { steps: TeachersSection; wide: boolean }) {
  if (steps.items.length === 0) return null;
  return (
    <View style={s.stepsBlock}>
      <Text style={wide ? s.heading : s.headingPhone} accessibilityRole="header">
        {steps.title}
      </Text>
      <View style={[s.steps, wide && s.stepsWide]}>
        {steps.items.map((st, i) => {
          const tone = STEP_TONES[i % STEP_TONES.length];
          return (
            <Fragment key={st.title}>
              {wide && i > 0 ? (
                <View style={s.arrow}>
                  <Icon name="arrowRight" size={IconSize.section} color={Maple.blue} />
                </View>
              ) : null}
              <View style={[s.step, wide && s.stepWide]}>
                <View style={[s.badge, { backgroundColor: tone.badge }]}>
                  <Text style={s.badgeText}>{i + 1}</Text>
                </View>
                <View style={s.stepRow}>
                  <View style={[s.tile, { backgroundColor: tone.ground }]}>
                    <Icon name={st.icon} size={IconSize.feature} color={tone.badge} />
                  </View>
                  <View style={s.grow}>
                    <Text style={s.cardTitle}>{st.title}</Text>
                    <Text style={s.cardBody}>{st.body}</Text>
                  </View>
                </View>
              </View>
            </Fragment>
          );
        })}
      </View>
    </View>
  );
}

function Testimonial({ q, wide }: { q: TeachersTestimonial; wide: boolean }) {
  return (
    <View style={[s.quoteCard, wide && s.quoteCardWide]}>
      {q.photo ? <Image source={q.photo} accessibilityLabel={q.name} style={wide ? s.quotePhoto : s.quotePhotoPhone} contentFit="cover" /> : null}
      <View style={[s.grow, s.quoteText]}>
        <Text style={s.quote}>“{q.quote}”</Text>
        <View style={s.byline}>
          <Text style={s.name}>{q.name}</Text>
          {q.role ? <Text style={s.role}>{q.role}</Text> : null}
          {q.verified ? (
            <View style={s.verified}>
              <Icon name="verified" size={IconSize.inline} color={Maple.blue} />
              <Text style={s.verifiedText}>Verified Teacher</Text>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export function TeachersBody({ page, wide }: { page: TeachersPage; wide: boolean }) {
  const right = page.steps.items.length > 0 || page.testimonial;
  return (
    <View style={[s.row, wide && s.rowWide]}>
      <Why why={page.why} wide={wide} />
      {right ? (
        <View style={[s.right, wide && s.rightWide]}>
          <Steps steps={page.steps} wide={wide} />
          {page.testimonial ? <Testimonial q={page.testimonial} wide={wide} /> : null}
        </View>
      ) : null}
    </View>
  );
}

export function TeachersJoin({ page, wide }: { page: TeachersPage; wide: boolean }) {
  const { join } = page;
  return (
    <View style={[s.join, wide && s.joinWide]}>
      <LinearGradient colors={[Maple.navyDeep, Maple.blue]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {wide ? (
        <View style={s.joinIcon}>
          <Icon name="people" size={BANNER_ICON} color={Maple.white} />
        </View>
      ) : null}
      <View style={[s.grow, s.joinText]}>
        <Text style={wide ? s.joinTitleWide : s.joinTitle} accessibilityRole="header">
          {join.title}
        </Text>
        <Text style={wide ? s.joinBodyWide : s.joinBody}>{join.body}</Text>
      </View>
      {join.cta ? <LinkButton link={join.cta} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: { gap: Space.xxl },
  rowWide: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xxxl },
  why: { gap: Space.lg },
  whyWide: { flex: 1, minWidth: 0 },
  heading: { ...TypeScale.pageTitle, color: Maple.navy },
  headingPhone: { ...TypeScale.sectionTitle, color: Maple.navy },
  reason: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  tile: { width: TILE, height: TILE, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.card },
  grow: { flex: 1, minWidth: 0, gap: Space.xxs },
  cardTitle: { ...TypeScale.cardTitle, color: Maple.navy },
  cardBody: { ...TypeScale.bodySecondary, color: Maple.body },
  right: { gap: Space.xl },
  rightWide: { flex: 2, minWidth: 0 },
  stepsBlock: { gap: Space.lg },
  steps: { gap: Space.lg },
  stepsWide: { flexDirection: 'row', alignItems: 'stretch', gap: Space.sm },
  arrow: { justifyContent: 'center' },
  step: { paddingTop: Space.xl, paddingBottom: Space.lg, paddingHorizontal: Space.lg, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  stepWide: { flex: 1, minWidth: 0 },
  badge: { position: 'absolute', top: -BADGE / 2, left: Space.lg, width: BADGE, height: BADGE, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.pill },
  badgeText: { ...TypeScale.button, color: Maple.white },
  stepRow: { flexDirection: 'row', gap: Space.md },
  quoteCard: { overflow: 'hidden', gap: Space.md, padding: Space.md, borderRadius: Radii.panel, backgroundColor: Maple.surface, ...CARD_SHADOW },
  quoteCardWide: { flexDirection: 'row', alignItems: 'center', gap: Space.xl },
  quotePhoto: { ...PHOTO, borderRadius: Radii.card },
  quotePhotoPhone: { width: '100%', height: PHONE_PHOTO_HEIGHT, borderRadius: Radii.card },
  quoteText: { gap: Space.xs },
  quote: { ...TypeScale.lead, fontStyle: 'italic', color: Maple.navy },
  byline: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm },
  name: { ...TypeScale.button, color: Maple.navy },
  role: { ...TypeScale.meta, color: Maple.secondary },
  verified: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, paddingVertical: Space.xxs, paddingHorizontal: Space.sm, borderRadius: Radii.pill, backgroundColor: Maple.blueSoft },
  verifiedText: { ...TypeScale.meta, color: Maple.blue },
  join: { overflow: 'hidden', gap: Space.md, padding: Space.xl, borderRadius: Radii.panel, backgroundColor: Maple.navyDeep, alignItems: 'flex-start' },
  joinWide: { flexDirection: 'row', alignItems: 'center', gap: Space.xxl, paddingHorizontal: Space.huge + Space.xl },
  joinIcon: { paddingRight: Space.xxl, borderRightWidth: 1, borderRightColor: Maple.onBlueLine },
  joinText: { gap: Space.xxs },
  joinTitle: { ...TypeScale.displayCard, color: Maple.white },
  joinTitleWide: { ...TypeScale.pageTitle, color: Maple.white },
  joinBody: { ...TypeScale.bodySecondary, color: Maple.onBlueMuted },
  joinBodyWide: { ...TypeScale.body, color: Maple.onBlueMuted },
});
