/**
 * The For Schools hero (Dec 2026 reference): badge, three-line promise, ticks and the call to action on
 * the left; on wide screens the photo sits right of them with the handwritten note above the results
 * card, at the reference's sizes, and phones stack the photo and the card under the words.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PAGE_TITLE } from '@/lib/fonts/type';

import { ResultsCard } from './ResultsCard';
import { type SchoolsPage, titleParts } from './schools';

/** Where a school starts: sign-up with the School account chosen. */
export const SCHOOL_SIGN_UP = { pathname: '/sign-up', params: { role: 'school' } } as const;

/** The hero's height on wide screens, and the words' inset and width (the reference at 1920 wide). */
export const HERO_HEIGHT = 440;
const COPY_INSET = 64;
const COPY_WIDTH = 414;
/** The photo at the reference's scale, and how far right of the words it sits when there is room. */
const PHOTO_WIDTH = 448;
const PHOTO_SHIFT = 96;
/** The room right of the photo the note and results card need before the photo moves off the words. */
const CARD_ROOM = 314;
/** How far the photo's sides fade into the page. */
const FADE = 72;
const PHOTO_HEIGHT_PHONE = 240;
/** The note on the wall, top right, as the reference has it. */
const NOTE_WIDTH = 154;
const NOTE_HEIGHT = 120;
const NOTE_RIGHT = 53;
const NOTE_TOP = 17;
const FADE_IN = [Maple.canvas, 'transparent'] as const;
const FADE_OUT = ['transparent', Maple.canvas] as const;
const ACROSS = { start: { x: 0, y: 0 }, end: { x: 1, y: 0 } } as const;

function Title({ page, wide }: { page: SchoolsPage; wide: boolean }) {
  const lines = titleParts(page.title, page.highlight);
  return (
    <Text style={wide ? s.title : s.titlePhone} {...PAGE_TITLE}>
      {lines.map((line, i) => (
        <Text key={`${i}-${line.before}`}>
          {line.before}
          {line.accent ? <Text style={s.accent}>{line.accent}</Text> : null}
          {line.after}
          {i < lines.length - 1 ? '\n' : ''}
        </Text>
      ))}
    </Text>
  );
}

function Copy({ page, wide }: { page: SchoolsPage; wide: boolean }) {
  const demo = page.demo;
  return (
    <View style={wide ? s.copyWide : s.copy}>
      <View style={s.badge}>
        <Icon name="building" size={IconSize.inline} color={Maple.blueText} />
        <Text style={s.badgeText}>{page.eyebrow.toUpperCase()}</Text>
      </View>
      <Title page={page} wide={wide} />
      <Text style={s.sub}>{page.sub}</Text>
      <View style={s.promises}>
        {page.promises.map((p) => (
          <View key={p} style={s.promise}>
            <Icon name="check" size={IconSize.inline} color={Maple.blueText} />
            <Text style={s.promiseText}>{p}</Text>
          </View>
        ))}
      </View>
      <View style={wide ? s.ctas : s.ctasPhone}>
        <Button label={page.setup.cta} size="large" icon="arrowRight" onPress={() => router.push(SCHOOL_SIGN_UP)} />
        {demo ? <Button label={demo.label} variant="secondary" size="large" icon="play" onPress={() => router.push(demo.href)} /> : null}
      </View>
    </View>
  );
}

/** Wide screens: the photo faded into the page, the note above the results card at the right. */
function Art({ page }: { page: SchoolsPage }) {
  const [room, setRoom] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setRoom(e.nativeEvent.layout.width);
  const shift = Math.max(0, Math.min(PHOTO_SHIFT, room - PHOTO_WIDTH - CARD_ROOM));
  // The note hangs on the wall right of the photo; where the photo fills the room it would cover a face.
  const wall = room - shift - PHOTO_WIDTH >= NOTE_WIDTH + NOTE_RIGHT;
  return (
    <View style={s.art} onLayout={onLayout}>
      {page.photo ? (
        <View style={[s.photo, { left: shift }]}>
          <Image source={page.photo} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" accessibilityLabel={page.photoLabel} />
          <LinearGradient colors={FADE_IN} {...ACROSS} style={[s.fade, s.fadeLeft]} pointerEvents="none" />
          <LinearGradient colors={FADE_OUT} {...ACROSS} style={[s.fade, s.fadeRight]} pointerEvents="none" />
        </View>
      ) : null}
      {page.note && wall ? <Image decorative source={page.note} style={s.note} contentFit="contain" /> : null}
      {page.results ? <ResultsCard results={page.results} floating /> : null}
    </View>
  );
}

/** Phones: the photo, then the results card under it. */
function PhonePhoto({ page }: { page: SchoolsPage }) {
  return (
    <View style={s.photoStack}>
      {page.photo ? (
        <View style={s.photoPhone}>
          <Image source={page.photo} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" accessibilityLabel={page.photoLabel} />
        </View>
      ) : null}
      {page.results ? <ResultsCard results={page.results} floating={false} /> : null}
    </View>
  );
}

export function SchoolsHero({ page, wide }: { page: SchoolsPage; wide: boolean }) {
  if (!wide) {
    return (
      <View style={s.hero}>
        <Copy page={page} wide={false} />
        <PhonePhoto page={page} />
      </View>
    );
  }
  return (
    <View style={s.heroWide}>
      <Copy page={page} wide />
      <Art page={page} />
    </View>
  );
}

const s = StyleSheet.create({
  hero: { gap: Space.xl },
  heroWide: { flexDirection: 'row', height: HERO_HEIGHT },
  copy: { gap: Space.md },
  copyWide: { width: COPY_WIDTH, marginLeft: COPY_INSET, paddingTop: Space.xl, zIndex: 1 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    alignSelf: 'flex-start',
    minHeight: ControlHeight.compact,
    paddingHorizontal: Space.sm,
    marginBottom: Space.md,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSelected,
  },
  badgeText: { ...TypeScale.meta, fontWeight: '700', letterSpacing: 0.6, color: Maple.blueText },
  title: { ...TypeScale.displayStack, color: Maple.navy, marginBottom: Space.xs },
  titlePhone: { ...TypeScale.displayTitlePhone, color: Maple.navy },
  accent: { color: Maple.blue },
  sub: { ...TypeScale.bodySecondary, color: Maple.body, marginBottom: Space.xs },
  promises: { gap: Space.xs },
  promise: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  promiseText: { ...TypeScale.bodySecondary, color: Maple.body, flexShrink: 1 },
  ctas: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm, marginTop: Space.xl },
  ctasPhone: { gap: Space.sm, marginTop: Space.xs },
  art: { flex: 1, minWidth: 0 },
  photo: { position: 'absolute', top: 0, width: PHOTO_WIDTH, height: HERO_HEIGHT, overflow: 'hidden' },
  fade: { position: 'absolute', top: 0, bottom: 0, width: FADE },
  fadeLeft: { left: 0 },
  fadeRight: { right: 0 },
  photoPhone: { height: PHOTO_HEIGHT_PHONE, overflow: 'hidden', borderRadius: Radii.panel, backgroundColor: Maple.blueSoft },
  photoStack: { gap: Space.md },
  note: { position: 'absolute', top: NOTE_TOP, right: NOTE_RIGHT, width: NOTE_WIDTH, height: NOTE_HEIGHT },
});
