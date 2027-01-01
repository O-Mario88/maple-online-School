import { type Href, router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { PageScroll } from '@/components/shell/PageScroll';
import { PageTitle, useContentWidth } from '@/components/ui';
import { Maple, Radii, TypeScale } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { CYCLE_LENGTHS } from '@/lib/billing';
import { PAGE_GUTTER, PAGE_TOP } from '@/lib/layout';

import { LengthToggle } from './LengthToggle';
import { C, Pill, PlanIcon, Popular, type Pricing, STUDENT, usePricing } from './pricing-parts';

/** Under this much room the plans drop below the heading instead of sitting beside it. */
const STACK_BELOW = 1080;
/** The payment marks are stored at the old drawing's height; this draws them at the row's. */
const LOGO_SCALE = 0.75;

function Hero({ p }: { p: Pricing }) {
  return (
    <View style={s.hero}>
      <View style={s.heroText}>
        <Pill p={p} size={12.5} height={28} />
        <PageTitle style={s.title}>{p.copy.title}</PageTitle>
        <Text style={s.sub}>{p.copy.subtitle}</Text>
      </View>
      <Image source={STUDENT} style={s.photo} contentFit="contain" accessibilityLabel="A smiling Maple learner" />
    </View>
  );
}

function FreeCard({ p }: { p: Pricing }) {
  if (!p.freeCard) return null;
  return (
    <View style={[s.card, s.free]}>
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

function Plans({ p }: { p: Pricing }) {
  return (
    <>
      <Text style={s.planHead}>Choose Your Plan</Text>
      <Text style={s.planSub}>Get back to full learning and reach your goals faster.</Text>
      {p.lengths ? (
        <View style={s.lengths}>
          <LengthToggle lengths={CYCLE_LENGTHS} value={p.cycle} onChange={p.setCycle} />
        </View>
      ) : null}
      <View style={s.cards}>
        {p.plans.map((plan) => (
          <View key={plan.id} role="group" accessibilityLabel={`${plan.name} plan`} style={[s.card, s.plan, plan.popular && s.planPopular]}>
            {plan.popular ? (
              <View style={s.popularAt}>
                <Popular size={12} height={24} />
              </View>
            ) : null}
            <PlanIcon plan={plan} size={40} />
            <Text style={s.planName}>{plan.name}</Text>
            <Text style={s.planBlurb}>{plan.blurb}</Text>
            <Text style={s.planPrice}>{p.priceOf(plan).amount}</Text>
            <Text style={s.planPer}>{p.priceOf(plan).unit}</Text>
            {p.priceOf(plan).note ? <Text style={s.planNote}>{p.priceOf(plan).note}</Text> : null}
            <View style={s.features}>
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
        ))}
      </View>
    </>
  );
}

function Mode({ p }: { p: Pricing }) {
  return (
    <Pressable style={[s.card, s.mode]} onPress={p.browseFree} accessibilityRole="button">
      <View style={s.tile}>
        <Icon name="rocket" size={24} color={C.blue} />
      </View>
      <View style={s.flex}>
        <Text style={s.cardTitle}>{p.modeLabel}</Text>
        <Text style={s.cardBody}>{p.modeBody}</Text>
      </View>
      <Icon name="arrowRight" size={20} color={C.muted} />
    </Pressable>
  );
}

function Promises({ p }: { p: Pricing }) {
  return (
    <View style={s.promises}>
      {p.promises.map((m, i) => (
        <View key={m.title} style={[s.promise, i > 0 && s.promiseLine]}>
          <View style={s.promiseIcon}>
            <Icon name={m.icon} size={20} color={C.blue} />
          </View>
          <View style={s.flex}>
            <Text style={s.promiseTitle}>{m.title}</Text>
            <Text style={s.promiseBody}>{m.body}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function Accepts({ p }: { p: Pricing }) {
  return (
    <View style={[s.card, s.accepts]}>
      <Text style={s.cardTitle}>We Accept</Text>
      <View style={s.logos}>
        {p.accepts.map((l) => (
          <Image key={l.name} source={l.logo} style={[s.logo, { width: l.width * LOGO_SCALE }]} contentFit="contain" accessibilityLabel={l.name} />
        ))}
      </View>
      <View style={s.acceptsLine} />
      <Pressable style={s.extension} onPress={p.extension} accessibilityRole="button">
        <Icon name="gift" size={22} color={C.blue} />
        <Text style={s.extensionAsk}>Need more time?</Text>
        <Text style={s.extensionLink}>Request a short extension</Text>
        <Icon name="arrowRight" size={18} color={C.blue} />
      </Pressable>
    </View>
  );
}

/**
 * Plans on a laptop, inside the frame of whoever is choosing (the learner's and teacher's top bar, the school's
 * sidebar): the heading and the free plan on the left, the plans on the right, then what payment brings and how to
 * pay. Written at the Accounting page's sizes on its ground, in its cards; a narrow page stacks the two columns.
 */
export function PricingDesk() {
  const p = usePricing();
  const stacked = useContentWidth() - 2 * PAGE_GUTTER < STACK_BELOW;
  return (
    <PageScroll style={s.root} contentContainerStyle={s.box}>
      <View style={[s.band, stacked && s.bandStacked]}>
        <View style={[s.left, stacked && s.whole]}>
          <Hero p={p} />
          <FreeCard p={p} />
        </View>
        <View style={[s.right, stacked && s.whole]}>
          <Plans p={p} />
        </View>
      </View>
      <View style={[s.band, s.bandCentred, stacked && s.bandStacked]}>
        <View style={[s.left, stacked && s.whole]}>
          <Mode p={p} />
        </View>
        <View style={[s.right, stacked && s.whole]}>
          <Promises p={p} />
        </View>
      </View>
      <Accepts p={p} />
    </PageScroll>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  root: { flex: 1, backgroundColor: C.canvas },
  box: { paddingHorizontal: PAGE_GUTTER, paddingTop: PAGE_TOP, paddingBottom: 30, gap: 16 },

  band: { flexDirection: 'row', alignItems: 'stretch', gap: 20 },
  bandCentred: { alignItems: 'center' },
  bandStacked: { flexDirection: 'column', alignItems: 'stretch' },
  left: { flex: 5, minWidth: 0, gap: 16 },
  right: { flex: 7, minWidth: 0 },
  whole: { flex: 0, flexBasis: 'auto' },

  card: { padding: 16, borderRadius: Radii.card, borderWidth: 1, borderColor: C.line, backgroundColor: C.white },
  cardTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: C.ink },
  cardBody: { marginTop: 2, fontSize: 13.5, lineHeight: 20, color: C.muted },
  tile: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.tile, backgroundColor: C.soft },

  hero: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  heroText: { flex: 1, minWidth: 0 },
  title: { marginTop: 12, color: C.ink },
  sub: { marginTop: 8, fontSize: 15.5, lineHeight: 23, color: C.muted },
  photo: { width: 196, height: 227 },

  free: { flex: 1, flexDirection: 'row', gap: 14 },
  freeSub: { marginTop: 2, marginBottom: 6, fontSize: 12.5, lineHeight: 18, fontWeight: '600', color: C.green },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 30 },
  checkText: { flex: 1, fontSize: 13.5, lineHeight: 20, color: C.ink },

  planHead: { ...TypeScale.sectionTitle, color: C.ink },
  planSub: { marginTop: 2, fontSize: 13.5, lineHeight: 20, color: C.muted },
  lengths: { marginTop: 14 },
  cards: { flex: 1, marginTop: 24, flexDirection: 'row', alignItems: 'stretch', gap: 14 },
  plan: { flex: 1, minWidth: 0 },
  planPopular: { borderColor: C.goldLine, backgroundColor: C.goldSoft },
  popularAt: { position: 'absolute', top: -12, left: 0, right: 0, alignItems: 'center' },
  planName: { marginTop: 10, fontSize: 18, lineHeight: 24, fontWeight: '700', color: C.ink },
  planBlurb: { marginTop: 4, minHeight: 54, fontSize: 12.5, lineHeight: 18, color: C.muted },
  planPrice: { ...TypeScale.sectionTitle, marginTop: 10, color: C.ink },
  planPer: { fontSize: 12.5, lineHeight: 18, color: C.muted },
  planNote: { fontSize: 12.5, lineHeight: 18, color: C.green },
  features: { flex: 1, marginTop: 12, marginBottom: 16, gap: 7 },
  feature: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  featureText: { flex: 1, fontSize: 12.5, lineHeight: 17, color: C.ink },
  choose: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 10, borderRadius: Radii.controlLarge, borderWidth: 1.5, borderColor: C.blue, backgroundColor: C.white },
  choosePopular: { backgroundColor: C.blue },
  chooseText: { ...TypeScale.button, color: C.blue },
  chooseCurrent: { borderColor: Palette.green300e, backgroundColor: Maple.successSoft },
  chooseCurrentText: { color: C.green },
  choosePopularText: { color: C.white },

  mode: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  promises: { flexDirection: 'row' },
  promise: { flex: 1, flexDirection: 'row', gap: 12 },
  promiseLine: { paddingLeft: 16, borderLeftWidth: 1, borderLeftColor: C.line },
  promiseIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: C.soft },
  promiseTitle: { fontSize: 13.5, lineHeight: 20, fontWeight: '700', color: C.ink },
  promiseBody: { marginTop: 2, fontSize: 12.5, lineHeight: 18, color: C.muted },

  accepts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 24, rowGap: 12 },
  logos: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  logo: { height: 36 },
  acceptsLine: { width: 1, height: 36, backgroundColor: C.line },
  extension: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  extensionAsk: { fontSize: 15, lineHeight: 22, fontWeight: '700', color: C.ink },
  extensionLink: { ...TypeScale.button, fontWeight: '700', color: C.blue },
});
