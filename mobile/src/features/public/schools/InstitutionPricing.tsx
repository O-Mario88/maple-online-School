import { Image, type Picture } from '@/components/picture';
import { LinearGradient } from 'expo-linear-gradient';
import { type Href, router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import type { PlanVersion } from '@/features/school/subscription/plans';
import type { MockData } from '@/mock';
import { Maple, Radii } from '@/constants/maple';
import { PageTitle } from '@/components/ui/page-title';
import { shared, startSchool } from './pricing-shared';

type Admin = MockData['schoolAdmin'];
/** The page as the design draws it: the sample's, or the plans Maple published (with pictures from the API). */
export type PricingData = Pick<Admin, 'comparison' | 'planCards' | 'planVersions'> & {
  institutionPricing: Omit<Admin['institutionPricing'], 'hero' | 'campus'> & { hero: Picture | null; campus: Picture | null };
};

const NAVY = Maple.navyDeep;
const INK = Maple.navy;
const BODY = Maple.body;
const BLUE = Maple.blue;
const BRAND_BLUE = Maple.blue;
const BRAND_SOFT = Maple.blueSoft;
const LINE = Maple.blueSelected;
const GREEN = Maple.successText;
const WHITE = Maple.surface;

const ugx = (n: number) => `UGX ${n.toLocaleString('en-US')}`;
/** A plan button starts school onboarding with the plan chosen; nothing is activated or charged here. */
const choose = (planId: string) => router.push(`/admin/onboarding?plan=${planId}` as Href);

function Hero({ d, phone = false }: { d: PricingData; phone?: boolean }) {
  const p = d.institutionPricing;
  return (
    <View style={phone ? s.heroP : s.hero}>
      <View style={s.eyebrow}>
        <Icon name="building" size={15} color={BRAND_BLUE} />
        <Text style={s.eyebrowText}>{p.eyebrow}</Text>
      </View>
      <PageTitle style={[s.title, phone && s.titleP]}>
        {p.title}
      </PageTitle>
      <Text style={s.lede}>{p.sub}</Text>
      <View style={shared.ctas}>
        <Pressable style={shared.ctaPrimary} onPress={startSchool} accessibilityRole="button">
          <Text style={shared.ctaPrimaryText}>Start Your School</Text>
          <Icon name="arrowRight" size={16} color={WHITE} />
        </Pressable>
        <Pressable style={shared.ctaGhost} onPress={() => router.push('/schools' as Href)} accessibilityRole="link">
          <Icon name="playFill" size={14} color={NAVY} />
          <Text style={shared.ctaGhostText}>Explore the Platform</Text>
        </Pressable>
      </View>
      <View style={s.trust}>
        {p.trust.map((t, i) => (
          <View key={t.label} style={[s.trustItem, i > 0 && s.trustLine]}>
            <Icon name={t.icon} size={22} color={BLUE} />
            <Text style={s.trustText}>{t.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function PlanCardView({ card, plan, phone = false }: { card: PricingData['planCards'][number]; plan: PlanVersion; phone?: boolean }) {
  return (
    <View style={[s.plan, phone ? null : s.planD, card.popular && s.planOn]}>
      {card.popular ? <Text style={s.popular}>Most Popular</Text> : null}
      <View style={s.planHead}>
        <Icon name={card.icon} size={26} color={BRAND_BLUE} />
        <View style={shared.flex}>
          <Text style={s.planName}>{plan.name}</Text>
          <Text style={s.planTag}>{card.tagline}</Text>
        </View>
      </View>
      <Text style={s.price}>{ugx(plan.priceUGX)}</Text>
      <Text style={s.per}>per term</Text>
      <View style={s.cap}>
        <Icon name="people" size={14} color={BRAND_BLUE} />
        <Text style={s.capText}>{`Up to ${plan.learners.toLocaleString('en-US')} learners`}</Text>
      </View>
      {card.lead ? <Text style={s.lead}>{card.lead}</Text> : null}
      <View style={s.features}>
        {card.features.map((f) => (
          <View key={f} style={shared.feature}>
            <Icon name="tick" size={13} color={GREEN} />
            <Text style={s.featureText}>{f}</Text>
          </View>
        ))}
      </View>
      <View style={shared.flex} />
      <Pressable style={card.popular ? s.choosePrimary : s.choose} onPress={() => choose(plan.planId)} accessibilityRole="button" accessibilityLabel={`${card.cta}: ${plan.name}, ${ugx(plan.priceUGX)} per term`}>
        <Text style={card.popular ? s.chooseTextOn : s.chooseText}>{card.cta}</Text>
      </Pressable>
    </View>
  );
}

function Plans({ d, phone = false }: { d: PricingData; phone?: boolean }) {
  return (
    <View style={phone ? s.plansP : s.plans}>
      {d.planCards.map((c) => {
        const plan = d.planVersions.find((p) => p.planId === c.planId);
        return plan ? <PlanCardView key={c.planId} card={c} plan={plan} phone={phone} /> : null;
      })}
    </View>
  );
}

function Advantage({ d, phone = false }: { d: PricingData; phone?: boolean }) {
  const p = d.institutionPricing;
  return (
    <View style={[s.adv, phone ? null : s.advD]}>
      <Text style={s.advTitle}>The Maple Advantage</Text>
      {p.advantage.map((a) => (
        <View key={a.title} style={s.advRow}>
          <View style={s.advIcon}>
            <Icon name={a.icon} size={20} color={BRAND_BLUE} />
          </View>
          <View style={shared.flex}>
            <Text style={s.advRowTitle}>{a.title}</Text>
            <Text style={shared.small}>{a.sub}</Text>
          </View>
        </View>
      ))}
      {p.campus ? <Image source={p.campus} style={[s.campus, phone && s.campusP]} contentFit="cover" accessibilityLabel="A Maple-powered school campus" /> : null}
    </View>
  );
}

function Pillars({ d, phone = false }: { d: PricingData; phone?: boolean }) {
  return (
    <View style={[s.pillars, phone && s.pillarsP]}>
      <View style={phone ? undefined : s.pillarsText}>
        <Text style={s.pillarsTitle}>More Than School Software</Text>
        <Text style={shared.small}>Maple brings together everything your school needs in one connected platform.</Text>
      </View>
      <View style={s.pillarRow}>
        {d.institutionPricing.pillars.map((x) => (
          <View key={x.label} style={[s.pillar, phone && s.pillarP]}>
            <Icon name={x.icon} size={24} color={BRAND_BLUE} />
            <Text style={s.pillarText}>{x.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The top of the page on wide screens: hero, the three plans, The Maple Advantage, and the platform strip. */
export function PricingTop({ d }: { d: PricingData }) {
  return (
    <View style={s.top}>
      <LinearGradient colors={[Maple.blueSoft, Maple.blueSoft]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={s.swoosh} />
      {d.institutionPricing.hero ? (
        <Image source={d.institutionPricing.hero} style={s.heroPhoto} contentFit="cover" accessibilityLabel="Teachers and learners using Maple" />
      ) : null}
      <View style={s.topRow}>
        <Hero d={d} />
        <View style={s.middle}>
          <Plans d={d} />
          <Pillars d={d} />
        </View>
        <Advantage d={d} />
      </View>
    </View>
  );
}

/** The top of the page on phones, stacked. */
export function PricingTopPhone({ d }: { d: PricingData }) {
  return (
    <View style={s.topP}>
      <Hero d={d} phone />
      {d.institutionPricing.hero ? (
        <Image source={d.institutionPricing.hero} style={s.heroPhotoP} contentFit="cover" accessibilityLabel="Teachers and learners using Maple" />
      ) : null}
      <Plans d={d} phone />
      <Advantage d={d} phone />
      <Pillars d={d} phone />
    </View>
  );
}

const s = StyleSheet.create({
  top: { overflow: 'hidden', paddingTop: 22, paddingBottom: 18, paddingHorizontal: 36 },
  swoosh: { position: 'absolute', left: 150, top: 430, width: 420, height: 420, borderRadius: 210, backgroundColor: Maple.blueSelected },
  heroPhoto: { position: 'absolute', left: 250, top: 452, width: 255, height: 232, borderTopLeftRadius: 120 },
  topRow: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  hero: { width: 460, gap: 14, paddingTop: 8 },
  heroP: { gap: 14 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: BRAND_SOFT },
  eyebrowText: { fontSize: 12.5, fontWeight: '600', color: NAVY },
  title: { fontSize: 31, lineHeight: 36, fontWeight: '800', letterSpacing: -0.6, color: NAVY },
  titleP: { fontSize: 26, lineHeight: 31 },
  lede: { fontSize: 14.5, lineHeight: 21, color: INK },
  trust: { flexDirection: 'row', marginTop: 18 },
  trustItem: { alignItems: 'center', gap: 6, paddingHorizontal: 12 },
  trustLine: { borderLeftWidth: 1, borderLeftColor: LINE },
  trustText: { fontSize: 11.5, color: INK },
  middle: { width: 690, gap: 14 },
  plans: { flexDirection: 'row', gap: 10, alignItems: 'stretch' },
  plansP: { gap: 14 },
  plan: { gap: 6, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE, shadowColor: NAVY, shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
  planD: { flex: 1, minHeight: 350 },
  planOn: { borderWidth: 1.5, borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
  popular: { position: 'absolute', top: -11, alignSelf: 'center', overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 3, borderRadius: 8, fontSize: 11, fontWeight: '600', color: WHITE, backgroundColor: BRAND_BLUE },
  planHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  planName: { fontSize: 16, fontWeight: '700', color: NAVY },
  planTag: { marginTop: 2, fontSize: 11.5, lineHeight: 15, color: BODY },
  price: { marginTop: 8, fontSize: 21, fontWeight: '800', color: NAVY },
  per: { fontSize: 12, color: BODY },
  cap: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, backgroundColor: BRAND_SOFT },
  capText: { fontSize: 12, fontWeight: '600', color: Maple.blueHover },
  lead: { marginTop: 4, fontSize: 12, fontWeight: '600', color: NAVY },
  features: { gap: 5, marginTop: 4 },
  featureText: { flexShrink: 1, fontSize: 11.5, color: INK },
  choose: { height: 34, alignItems: 'center', justifyContent: 'center', marginTop: 10, borderRadius: 17, borderWidth: 1.5, borderColor: Maple.blueLine },
  chooseText: { fontSize: 13, fontWeight: '600', color: BLUE },
  choosePrimary: { height: 34, alignItems: 'center', justifyContent: 'center', marginTop: 10, borderRadius: Radii.control, backgroundColor: BRAND_BLUE },
  chooseTextOn: { fontSize: 13, fontWeight: '600', color: WHITE },
  adv: { gap: 12, overflow: 'hidden', paddingTop: 16, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  advD: { flex: 1 },
  advTitle: { fontSize: 17, fontWeight: '800', color: NAVY },
  advRow: { flexDirection: 'row', gap: 12 },
  advIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: BRAND_SOFT },
  advRowTitle: { fontSize: 12.5, fontWeight: '700', color: NAVY },
  campus: { height: 150, marginHorizontal: -16, marginTop: 4 },
  campusP: { height: 130 },
  pillars: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  pillarsP: { flexDirection: 'column', alignItems: 'stretch' },
  pillarsText: { width: 210 },
  pillarsTitle: { fontSize: 15.5, fontWeight: '800', color: NAVY },
  pillarRow: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  pillar: { width: 62, alignItems: 'center', gap: 5 },
  pillarP: { width: '30%' },
  pillarText: { fontSize: 10.5, lineHeight: 13, color: INK, textAlign: 'center' },
  topP: { gap: 16 },
  heroPhotoP: { width: '100%', height: 200, borderRadius: 16 },
});
