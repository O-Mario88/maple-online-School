/**
 * The pricing page's study passes: the heading with the monthly, term and annual toggle, then a card
 * for each pass with its price for the chosen period, what it includes and leaves out, and its button.
 */
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button } from '@/components/ui';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { LengthToggle } from '@/features/access/LengthToggle';
import { CYCLE_LENGTHS, CYCLES, type Cycle, planPrice } from '@/lib/billing';
import { formatMoney } from '@/lib/finance/fees';

import { CARD_SHADOW } from '../palette';
import { choosePassLabel, FREE_PLAN, type PricingPage, type PricingPass } from './pricing';

/** Where every pass's button leads a visitor: a free account first, then the pass. */
const SIGN_UP: Href = '/sign-up';

/** Below the desktop layout, passes sit two to a row once each can be this wide. */
const PAIR_MIN = 300;

function Feature({ label, on }: { label: string; on: boolean }) {
  return (
    <View style={s.feature}>
      <Icon name={on ? 'tick' : 'minus'} size={IconSize.inline} color={on ? Maple.success : Maple.faint} />
      <Text style={[s.featureText, !on && s.featureOff]}>{label}</Text>
    </View>
  );
}

function PassCard({ pass, cycle, wide }: { pass: PricingPass; cycle: Cycle; wide: boolean }) {
  const free = pass.id === FREE_PLAN || pass.monthly === 0;
  const price = planPrice(pass.monthly, free ? 'monthly' : cycle);
  const unit = free ? CYCLES.monthly.unit : CYCLES[cycle].unit;
  return (
    <View style={[s.card, wide ? s.cardWide : s.cardPhone, pass.popular && s.cardPopular]}>
      {pass.popular ? (
        <View style={s.badge}>
          <Icon name="star" size={12} color={Maple.white} />
          <Text style={s.badgeText}>Most popular</Text>
        </View>
      ) : null}
      <Text style={s.name}>{pass.name}</Text>
      <View>
        <Text style={s.price}>{formatMoney(price.total, pass.currency)}</Text>
        <Text style={s.unit}>{unit}</Text>
        {!free && cycle !== 'monthly' ? <Text style={s.saving}>{`${formatMoney(price.perMonth, pass.currency)} a month, ${price.saving}% off`}</Text> : null}
      </View>
      <Text style={s.blurb}>{pass.blurb}</Text>
      <View style={s.features}>
        {pass.included.map((f) => (
          <Feature key={`in-${f}`} label={f} on />
        ))}
        {pass.excluded.map((f) => (
          <Feature key={`out-${f}`} label={f} on={false} />
        ))}
      </View>
      <View style={s.action}>
        <Button label={choosePassLabel(pass)} variant={pass.popular ? 'primary' : 'secondary'} block onPress={() => router.push(SIGN_UP)} />
      </View>
    </View>
  );
}

export function Passes({ page, wide }: { page: PricingPage; wide: boolean }) {
  const [cycle, setCycle] = useState<Cycle>('monthly');
  return (
    <View style={s.section}>
      <View style={[s.head, wide && s.headWide]}>
        <View style={s.headCopy}>
          <Text style={s.title} accessibilityRole="header">
            {page.passes.title}
          </Text>
          <Text style={s.sub}>{page.passes.sub}</Text>
        </View>
        <LengthToggle lengths={CYCLE_LENGTHS} value={cycle} onChange={setCycle} />
      </View>
      <View style={[s.cards, wide && s.cardsWide]}>
        {page.plans.map((p) => (
          <PassCard key={p.id} pass={p} cycle={cycle} wide={wide} />
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  section: { gap: Space.lg },
  head: { gap: Space.sm },
  headWide: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  headCopy: { flexShrink: 1, gap: Space.xxs },
  title: { ...TypeScale.pageTitle, color: Maple.navy },
  sub: { ...TypeScale.body, color: Maple.body },
  cards: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: Space.md },
  cardsWide: { flexWrap: 'nowrap' },
  card: { gap: Space.sm, padding: Space.xl, borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, ...CARD_SHADOW },
  cardWide: { flex: 1, flexBasis: 0, minWidth: 0 },
  cardPhone: { flexGrow: 1, flexBasis: PAIR_MIN },
  cardPopular: { borderWidth: 2, borderColor: Maple.blue, backgroundColor: Maple.canvas },
  badge: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, alignSelf: 'flex-start', paddingHorizontal: Space.xs, paddingVertical: 3, borderRadius: Radii.control, backgroundColor: Maple.blue },
  badgeText: { ...TypeScale.meta, fontWeight: '600', color: Maple.white },
  name: { ...TypeScale.sectionTitle, color: Maple.navy },
  price: { ...TypeScale.displayTitlePhone, color: Maple.navy },
  unit: { ...TypeScale.meta, color: Maple.secondary },
  saving: { ...TypeScale.meta, color: Maple.successText },
  blurb: { ...TypeScale.bodySecondary, color: Maple.body },
  features: { gap: Space.xs },
  feature: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  featureText: { ...TypeScale.bodySecondary, flexShrink: 1, color: Maple.navy },
  featureOff: { color: Maple.muted },
  action: { marginTop: 'auto', paddingTop: Space.sm },
});
