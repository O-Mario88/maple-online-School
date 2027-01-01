import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { PageScroll } from '@/components/shell/PageScroll';
import { PageTitle } from '@/components/ui';
import { Maple, Radii } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { CYCLE_LENGTHS } from '@/lib/billing';
import { PAGE_GUTTER_PHONE } from '@/lib/layout';

import { LengthToggle } from './LengthToggle';
import { C, Pill, PlanIcon, Popular, type Pricing, STUDENT, usePricing } from './pricing-parts';

function Header({ p }: { p: Pricing }) {
  return (
    <View style={s.header}>
      <View style={s.blob} />
      <View style={s.headerText}>
        <Pill p={p} size={12} height={26} />
        <PageTitle style={s.title}>{p.copy.title}</PageTitle>
        <Text style={s.sub}>{p.copy.phone ?? p.copy.subtitle}</Text>
      </View>
      <Image source={STUDENT} style={s.photo} contentFit="contain" accessibilityLabel="A smiling Maple learner" />
    </View>
  );
}

function Brings({ p }: { p: Pricing }) {
  if (p.brings.length === 0) return null;
  return (
    <View style={[s.card, s.brings]}>
      {p.brings.map((b, i) => (
        <View key={b.label} style={[s.bring, i > 0 && s.bringLine]}>
          <View style={s.bringIcon}>
            <Icon name={b.icon} size={16} color={C.blue} />
          </View>
          <Text style={s.bringText}>{b.label}</Text>
        </View>
      ))}
    </View>
  );
}

function PlanRows({ p }: { p: Pricing }) {
  return (
    <>
      {p.phonePlans.map((x) => {
        const on = x.id === p.chosen;
        return (
          <Pressable
            key={x.id}
            style={[s.card, s.row, x.popular && s.rowPopular]}
            onPress={() => p.setChosen(x.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${x.name}, ${p.priceOf(x).amount} ${p.priceOf(x).unit}`}>
            {x.popular ? (
              <View style={s.popularAt}>
                <Popular size={11} height={22} />
              </View>
            ) : null}
            <PlanIcon plan={x} size={40} />
            <View style={s.rowText}>
              <Text style={s.rowName}>{x.name}</Text>
              <Text style={s.rowBlurb}>{(x.phoneBlurb ?? x.blurb).replace(/\n/g, ' ')}</Text>
            </View>
            <View style={s.rowLine} />
            <View style={s.rowPrice}>
              <Text style={s.rowAmount}>{p.priceOf(x).amount}</Text>
              <Text style={s.rowPer}>{p.priceOf(x).unit}</Text>
            </View>
            <View style={[s.radio, on && s.radioOn]}>{on ? <View style={s.radioDot} /> : null}</View>
          </Pressable>
        );
      })}
    </>
  );
}

/**
 * Plans on a phone, under the app's own top bar: the heading, what payment keeps, the plans to choose from and the
 * button that pays. Written at the Accounting page's phone sizes on its ground, in its cards.
 */
export function PricingPhone() {
  const p = usePricing();
  const plan = p.phonePlans.find((x) => x.id === p.chosen);
  return (
    <PageScroll style={s.root} contentContainerStyle={s.box}>
      <View style={s.page}>
        <Header p={p} />
        <Brings p={p} />
        <Pressable style={[s.card, s.mode]} onPress={p.browseFree} accessibilityRole="button">
          <Icon name="people" size={24} color={C.blue} />
          <View style={s.flex}>
            <Text style={s.cardTitle}>{p.modeLabel}</Text>
            <Text style={s.cardBody}>{p.onPlan ? 'Carry on with everything in your plan.' : p.learner ? 'Free plan: 5 lessons and 10 papers a month, 2 live classes a week.' : p.modeBody}</Text>
          </View>
          <Icon name="arrowRight" size={20} color={C.muted} />
        </Pressable>
        <View>
          <Text style={s.planHead}>Choose Your Plan</Text>
          <Text style={s.planSub}>Get back to full learning and reach your goals faster.</Text>
        </View>
        {p.lengths ? <LengthToggle compact lengths={CYCLE_LENGTHS} value={p.cycle} onChange={p.setCycle} /> : null}
        <PlanRows p={p} />
        {plan && plan.id === p.currentId ? (
          <View style={[s.pay, s.payCurrent]} accessible accessibilityLabel={`${plan.name} is your current plan`}>
            <Icon name="check" size={20} color={C.green} />
            <Text style={[s.payText, s.payCurrentText]}>Your current plan</Text>
          </View>
        ) : (
          <Pressable style={s.pay} onPress={() => (plan?.monthly ? p.pay(plan.id) : p.browseFree())} accessibilityRole="button">
            <Icon name={plan?.monthly ? 'lock' : 'gift'} size={20} color={C.white} />
            <Text style={s.payText}>{!plan?.monthly ? 'Continue free' : p.currentId ? `Switch to ${plan.short ?? plan.name}` : 'Pay to Continue'}</Text>
            <Icon name="arrowRight" size={20} color={C.white} />
          </Pressable>
        )}
        <View style={s.promises}>
          {p.promisesPhone.map((m, i) => (
            <View key={m.title} style={[s.promise, i > 0 && s.promiseLine]}>
              <Icon name={m.icon} size={15} color={C.blue} />
              <Text style={s.promiseText}>{m.title}</Text>
            </View>
          ))}
        </View>
      </View>
    </PageScroll>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  root: { flex: 1, backgroundColor: C.canvas },
  box: { paddingHorizontal: PAGE_GUTTER_PHONE, paddingTop: 14, paddingBottom: 28 },
  /** A tablet held upright keeps the phone's column rather than stretching each row across it. */
  page: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: 12 },

  card: { padding: 14, borderRadius: Radii.card, borderWidth: 1, borderColor: C.line, backgroundColor: C.white },
  cardTitle: { fontSize: 15, lineHeight: 21, fontWeight: '700', color: C.ink },
  cardBody: { marginTop: 1, fontSize: 12.5, lineHeight: 18, color: C.muted },

  header: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  headerText: { flex: 1, minWidth: 0, paddingBottom: 8 },
  blob: { position: 'absolute', right: 0, bottom: 0, width: 132, height: 132, borderTopLeftRadius: 64, borderTopRightRadius: 40, borderBottomLeftRadius: 18, backgroundColor: C.soft },
  photo: { width: 132, height: 153 },
  title: { marginTop: 10, color: C.ink },
  sub: { marginTop: 6, fontSize: 14, lineHeight: 21, color: C.muted },

  brings: { flexDirection: 'row', paddingHorizontal: 6 },
  bring: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8 },
  bringLine: { borderLeftWidth: 1, borderLeftColor: C.line },
  bringIcon: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, backgroundColor: C.soft },
  bringText: { flex: 1, fontSize: 12, lineHeight: 16, color: C.ink },

  mode: { flexDirection: 'row', alignItems: 'center', gap: 12 },

  planHead: { marginTop: 6, fontSize: 18, lineHeight: 24, fontWeight: '700', color: C.ink },
  planSub: { marginTop: 2, fontSize: 13, lineHeight: 19, color: C.muted },

  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowPopular: { marginTop: 6, paddingTop: 18, borderColor: C.goldLine, backgroundColor: C.goldSoft },
  popularAt: { position: 'absolute', top: -11, right: 22 },
  rowText: { flex: 1, minWidth: 0 },
  rowName: { fontSize: 15, lineHeight: 21, fontWeight: '700', color: C.ink },
  rowBlurb: { marginTop: 2, fontSize: 12, lineHeight: 17, color: C.muted },
  rowLine: { width: 1, alignSelf: 'stretch', backgroundColor: C.line },
  rowPrice: { width: 104 },
  rowAmount: { fontSize: 15, lineHeight: 21, fontWeight: '700', color: C.ink },
  rowPer: { marginTop: 2, fontSize: 12, lineHeight: 16, color: C.muted },
  radio: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 11, borderWidth: 1.5, borderColor: Maple.faint },
  radioOn: { borderWidth: 2, borderColor: C.blue },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: C.blue },

  pay: { marginTop: 6, height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: Radii.controlLarge, backgroundColor: C.blue },
  payText: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: C.white },
  payCurrent: { borderWidth: 1.5, borderColor: Palette.green300e, backgroundColor: Maple.successSoft },
  payCurrentText: { color: C.green },

  promises: { marginTop: 4, flexDirection: 'row', alignItems: 'center' },
  promise: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  promiseLine: { borderLeftWidth: 1, borderLeftColor: C.line },
  promiseText: { fontSize: 12, lineHeight: 16, color: C.ink },
});
