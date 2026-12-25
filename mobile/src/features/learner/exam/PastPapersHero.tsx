/**
 * The Exam Resources banner at the top of Past Papers (/learn/past-papers), as the designs draw it:
 * a navy panel with the gold-and-white eyebrow, the title, the promise, three features and the past paper
 * art on the right, its left edge faded into the panel.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay } from '@/constants/palette';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';
import { usePageTitle } from '@/components/ui';

const ART = require('@/assets/images/past-papers-hero.png') as number;
/** The art's width over its height (712 × 392). */
const ART_RATIO = 712 / 392;
/** On a phone the art fills the top right, from the eyebrow down to the promise. */
const PHONE_ART_HEIGHT = 168;

/** Each feature's two lines on a desktop, and the one word or two its box holds on a phone. */
const FEATURES: readonly { icon: IconName; lines: [string, string]; phone: string }[] = [
  { icon: 'doc', lines: ['Past papers', 'from major boards'], phone: 'Past papers' },
  { icon: 'chart', lines: ['Mark schemes', 'and solutions'], phone: 'Mark schemes' },
  { icon: 'target', lines: ['Practice & prepare', 'with real exams'], phone: 'Practice' },
];

/** The page's promise, and the same where some of the papers listed are Maple's own or samples, not an exam's. */
const WORDS = {
  real: { lead: 'Real exam papers, marked as you go.', practise: 'with real exams' },
  ownToo: { lead: 'Exam-style papers, marked as you go.', practise: 'for real exams' },
};

export function PastPapersHero({ wide, ownToo = false }: { wide: boolean; ownToo?: boolean }) {
  const words = ownToo ? WORDS.ownToo : WORDS.real;
  const titleType = usePageTitle();
  return (
    <View style={[styles.hero, wide ? styles.heroWide : styles.heroPhone]}>
      <LinearGradient colors={[Maple.navyDeep, Maple.navyDeep, Maple.blue]} locations={wide ? [0, 0.5, 1] : [0, 0.92, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={wide ? styles.artWide : styles.artPhone}>
        <Image decorative source={ART} style={styles.fill} contentFit="cover" />
        <LinearGradient colors={[Maple.navyDeep, Overlay.tint0B1A3FA0]} start={{ x: 0, y: 0.5 }} end={{ x: wide ? 0.22 : 0.4, y: 0.5 }} style={StyleSheet.absoluteFill} />
        {wide ? null : <LinearGradient colors={[Overlay.tint0B1A3FA0, Maple.navyDeep]} start={{ x: 0.5, y: 0.6 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} />}
      </View>
      <Text style={styles.eyebrow}>
        <Text style={styles.gold}>EXAM</Text> RESOURCES
      </Text>
      <Text style={[wide ? styles.title : styles.titlePhone, titleType]} {...PAGE_TITLE}>
        Past Papers
      </Text>
      <Text style={wide ? styles.lead : styles.leadPhone}>{words.lead}</Text>
      {wide ? (
        <View style={styles.features}>
          {FEATURES.map((f, i) => (
            <View key={f.icon} style={[styles.feature, i > 0 && styles.divided, i === 0 && styles.first]}>
              <Icon name={f.icon} size={IconSize.section} color={Maple.white} />
              <View>
                <Text style={styles.featureText}>{f.lines[0]}</Text>
                <Text style={styles.featureText}>{f.icon === 'target' ? words.practise : f.lines[1]}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : (
        // On a phone each feature is a box of its own, its icon over its short name.
        <View style={styles.featuresPhone}>
          {FEATURES.map((f) => (
            <View key={f.icon} style={styles.featurePhone}>
              <Icon name={f.icon} size={IconSize.standard} color={Maple.white} />
              <Text style={[styles.featureText, styles.centred]} numberOfLines={2}>
                {f.phone}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { overflow: 'hidden', borderRadius: Radii.panel, backgroundColor: Maple.navyDeep },
  heroWide: { minHeight: 280, paddingHorizontal: Space.huge + Space.xl, paddingVertical: Space.xxxl, gap: Space.xxs },
  heroPhone: { paddingHorizontal: Space.md, paddingTop: Space.xl, paddingBottom: Space.lg, gap: Space.xxs },
  fill: { width: '100%', height: '100%' },
  artWide: { position: 'absolute', top: 0, bottom: 0, right: 0, aspectRatio: ART_RATIO },
  artPhone: { position: 'absolute', top: 0, right: 0, width: '50%', height: PHONE_ART_HEIGHT },
  eyebrow: { ...TypeScale.eyebrow, color: Maple.white },
  gold: { color: Maple.gold },
  title: { ...TypeScale.displayTitle, color: Maple.white },
  titlePhone: { ...TypeScale.displayTitlePhone, color: Maple.white },
  lead: { ...TypeScale.lead, color: Maple.white, maxWidth: 520 },
  leadPhone: { ...TypeScale.bodySecondary, color: Maple.white, maxWidth: '62%' },
  features: { flexDirection: 'row', alignItems: 'center', marginTop: Space.xl },
  featuresPhone: { flexDirection: 'row', gap: Space.xs, marginTop: Space.lg },
  feature: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.xl },
  featurePhone: { flex: 1, minWidth: 0, alignItems: 'center', gap: Space.xxs, paddingVertical: Space.xs, paddingHorizontal: Space.xxs, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.onBlueLine, backgroundColor: Maple.onBlueTint },
  first: { paddingLeft: 0 },
  divided: { borderLeftWidth: 1, borderLeftColor: Maple.onBlueLine },
  featureText: { ...TypeScale.meta, color: Maple.white },
  centred: { textAlign: 'center' },
});
