/** The For Schools hero (Dec 2026 reference): badge, three-line promise, ticks, the calls to action and the photo. */
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PAGE_TITLE } from '@/lib/fonts/type';

import { type SchoolsPage, titleParts } from './schools';

/** Where a school starts: sign-up with the School account chosen. */
export const SCHOOL_SIGN_UP = { pathname: '/sign-up', params: { role: 'school' } } as const;

const PHOTO_HEIGHT = 440;
const PHOTO_HEIGHT_PHONE = 240;
const NOTE_WIDTH = 170;
const NOTE_HEIGHT = 130;
const PHOTO_LABEL = 'A teacher and three learners smiling at a laptop';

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

function Photo({ page, wide }: { page: SchoolsPage; wide: boolean }) {
  if (!page.photo) return null;
  return (
    <View style={wide ? s.photoWide : s.photoPhone}>
      <Image source={page.photo} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={PHOTO_LABEL} />
      {page.note && wide ? <Image decorative source={page.note} style={s.note} contentFit="contain" /> : null}
    </View>
  );
}

export function SchoolsHero({ page, wide }: { page: SchoolsPage; wide: boolean }) {
  const demo = page.demo;
  return (
    <View style={wide ? s.heroWide : s.hero}>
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
      <Photo page={page} wide={wide} />
    </View>
  );
}

const s = StyleSheet.create({
  hero: { gap: Space.xl },
  heroWide: { flexDirection: 'row', alignItems: 'center', gap: Space.xl },
  copy: { gap: Space.md },
  copyWide: { gap: Space.md, flex: 1, minWidth: 0, maxWidth: 560 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    alignSelf: 'flex-start',
    minHeight: ControlHeight.compact,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSelected,
  },
  badgeText: { ...TypeScale.meta, fontWeight: '700', letterSpacing: 0.6, color: Maple.blueText },
  title: { ...TypeScale.displayTitle, color: Maple.navy },
  titlePhone: { ...TypeScale.displayTitlePhone, color: Maple.navy },
  accent: { color: Maple.blue },
  sub: { ...TypeScale.body, color: Maple.body },
  promises: { gap: Space.xs },
  promise: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  promiseText: { ...TypeScale.bodySecondary, color: Maple.body, flexShrink: 1 },
  ctas: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm, marginTop: Space.xs },
  ctasPhone: { gap: Space.sm, marginTop: Space.xs },
  photoWide: { flex: 1.15, minWidth: 0, height: PHOTO_HEIGHT, overflow: 'hidden', borderRadius: Radii.panel, backgroundColor: Maple.blueSoft },
  photoPhone: { height: PHOTO_HEIGHT_PHONE, overflow: 'hidden', borderRadius: Radii.panel, backgroundColor: Maple.blueSoft },
  note: { position: 'absolute', top: Space.md, right: Space.md, width: NOTE_WIDTH, height: NOTE_HEIGHT },
});
