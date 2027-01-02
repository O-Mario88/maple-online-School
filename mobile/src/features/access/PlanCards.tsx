/**
 * The plans to choose from, each a card with its price, what it opens and its button: the same cards side by side on a
 * laptop and one below the other on a phone (Edwin, 2 January 2027).
 */
import { type Href, router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Radii, TypeScale } from '@/constants/maple';
import { Palette } from '@/constants/palette';

import { C, PlanIcon, Popular, type Pricing } from './pricing-parts';

/** What the Free plan holds. side fills the height left beside the plans. */
export function FreeCard({ p, side }: { p: Pricing; side: boolean }) {
  if (!p.freeCard) return null;
  return (
    <View style={[s.card, s.free, side && s.fill]}>
      <View style={s.tile}>
        <Icon name="gift" size={24} color={C.green} />
      </View>
      <View style={s.flex}>
        <Text style={s.cardTitle}>{p.freeCard.title}</Text>
        <Text style={s.freeSub}>{p.freeCard.sub}</Text>
        {p.freeCard.items.map((f) => (
          <Pressable key={f.label} style={s.check} onPress={() => router.push(f.href as Href)} accessibilityRole="link">
            <Icon name="tick" size={18} color={C.green} />
            <Text style={s.checkText}>{f.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function PlanCard({ p, plan, side }: { p: Pricing; plan: Pricing['plans'][number]; side: boolean }) {
  return (
    <View role="group" accessibilityLabel={`${plan.name} plan`} style={[s.card, side && s.plan, plan.popular && s.planPopular]}>
      {plan.popular ? (
        <View style={s.popularAt}>
          <Popular size={12} height={24} />
        </View>
      ) : null}
      <PlanIcon plan={plan} size={40} />
      <Text style={s.planName}>{plan.name}</Text>
      <Text style={[s.planBlurb, side && s.planBlurbSide]}>{plan.blurb}</Text>
      <Text style={s.planPrice}>{p.priceOf(plan).amount}</Text>
      <Text style={s.planPer}>{p.priceOf(plan).unit}</Text>
      {p.priceOf(plan).note ? <Text style={s.planNote}>{p.priceOf(plan).note}</Text> : null}
      <View style={[s.features, side && s.fill]}>
        {plan.features.map((f) => (
          <View key={f} style={s.feature}>
            <Icon name="tick" size={15} color={C.green} />
            <Text style={s.featureText}>{f}</Text>
          </View>
        ))}
      </View>
      {plan.id === p.currentId ? (
        <View style={[s.choose, s.chooseCurrent]} accessible accessibilityLabel={`${plan.name} is your current plan`}>
          <Icon name="check" size={18} color={C.green} />
          <Text style={[s.chooseText, s.chooseCurrentText]}>Current plan</Text>
        </View>
      ) : (
        <Pressable
          style={[s.choose, plan.popular && s.choosePopular]}
          onPress={() => p.pay(plan.id)}
          accessibilityRole="button"
          accessibilityLabel={`Choose ${plan.name}`}>
          <Text style={[s.chooseText, plan.popular && s.choosePopularText]} numberOfLines={1}>{`Choose ${plan.short ?? plan.name}`}</Text>
          {plan.popular ? <Icon name="arrowRight" size={18} color={C.white} /> : null}
        </Pressable>
      )}
    </View>
  );
}

/** side sets them in a row, their buttons level. */
export function PlanCards({ p, side }: { p: Pricing; side: boolean }) {
  return (
    <View style={[s.cards, side && s.cardsSide]}>
      {p.plans.map((plan) => (
        <PlanCard key={plan.id} p={p} plan={plan} side={side} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  fill: { flex: 1 },
  card: { padding: 16, borderRadius: Radii.card, borderWidth: 1, borderColor: C.line, backgroundColor: C.white },
  cardTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: C.ink },
  tile: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.tile, backgroundColor: C.soft },
  free: { flexDirection: 'row', gap: 14 },
  freeSub: { marginTop: 2, marginBottom: 6, fontSize: 12.5, lineHeight: 18, fontWeight: '600', color: C.green },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 30 },
  checkText: { flex: 1, fontSize: 13.5, lineHeight: 20, color: C.ink },
  cards: { gap: 24 },
  cardsSide: { flex: 1, marginTop: 24, flexDirection: 'row', alignItems: 'stretch', gap: 14 },
  plan: { flex: 1, minWidth: 0 },
  planPopular: { borderColor: C.goldLine, backgroundColor: C.goldSoft },
  popularAt: { position: 'absolute', top: -12, left: 0, right: 0, alignItems: 'center' },
  planName: { marginTop: 10, fontSize: 18, lineHeight: 24, fontWeight: '700', color: C.ink },
  planBlurb: { marginTop: 4, fontSize: 12.5, lineHeight: 18, color: C.muted },
  planBlurbSide: { minHeight: 54 },
  planPrice: { ...TypeScale.sectionTitle, marginTop: 10, color: C.ink },
  planPer: { fontSize: 12.5, lineHeight: 18, color: C.muted },
  planNote: { fontSize: 12.5, lineHeight: 18, color: C.green },
  features: { marginTop: 12, marginBottom: 16, gap: 7 },
  feature: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  featureText: { flex: 1, fontSize: 12.5, lineHeight: 17, color: C.ink },
  choose: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 10, borderRadius: Radii.controlLarge, borderWidth: 1.5, borderColor: C.blue, backgroundColor: C.white },
  choosePopular: { backgroundColor: C.blue },
  chooseText: { ...TypeScale.button, color: C.blue },
  chooseCurrent: { borderColor: Palette.green300e, backgroundColor: Maple.successSoft },
  chooseCurrentText: { color: C.green },
  choosePopularText: { color: C.white },
});
