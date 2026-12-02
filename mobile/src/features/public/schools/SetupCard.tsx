/** The For Schools 15-minute setup card (Dec 2026 reference): the clock, the four steps and the call to action. */
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Tap } from '@/components/ui';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';

import { CARD_SHADOW } from '../palette';
import type { SchoolsPage } from './schools';
import { SCHOOL_SIGN_UP } from './SchoolsHero';

const STEP = 28;

export function SetupCard({ page }: { page: SchoolsPage }) {
  const { setup, demo } = page;
  return (
    <View style={[s.card, CARD_SHADOW]}>
      <View style={s.head}>
        <Icon name="clock" size={IconSize.feature} color={Maple.blueText} />
        <View style={s.headText}>
          <Text style={s.title} accessibilityRole="header">
            {setup.title}
          </Text>
          <Text style={s.sub}>{setup.sub}</Text>
        </View>
      </View>
      <View style={s.steps}>
        {setup.steps.map((step, i) => (
          <View key={step.title} style={s.step}>
            <View style={s.number}>
              <Text style={s.numberText}>{i + 1}</Text>
            </View>
            <View style={s.stepText}>
              <Text style={s.stepTitle}>{step.title}</Text>
              <Text style={s.stepDetail}>{step.detail}</Text>
            </View>
          </View>
        ))}
      </View>
      <Button label={setup.cta} icon="arrowRight" block onPress={() => router.push(SCHOOL_SIGN_UP)} />
      {demo ? (
        <Tap role="link" label={demo.label} onPress={() => router.push(demo.href)} style={s.demo}>
          <Text style={s.demoText}>{demo.label}</Text>
        </Tap>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { flexGrow: 1, gap: Space.sm, paddingHorizontal: Space.xl, paddingTop: Space.md, paddingBottom: Space.lg, borderRadius: Radii.panel, backgroundColor: Maple.surface },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  headText: { flex: 1, minWidth: 0, gap: Space.xxs },
  title: { ...TypeScale.displayCard, color: Maple.navy },
  sub: { ...TypeScale.bodySecondary, color: Maple.secondary },
  steps: { gap: Space.xxs, paddingLeft: Space.xxxl },
  step: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  number: { width: STEP, height: STEP, borderRadius: STEP / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blue },
  numberText: { ...TypeScale.meta, fontWeight: '700', color: Maple.white },
  stepText: { flex: 1, minWidth: 0 },
  stepTitle: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  stepDetail: { ...TypeScale.meta, color: Maple.secondary },
  demo: { alignSelf: 'center' },
  demoText: { ...TypeScale.label, color: Maple.blueText },
});
