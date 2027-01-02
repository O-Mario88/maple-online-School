import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { PageScroll } from '@/components/shell/PageScroll';
import { PageTitle } from '@/components/ui';
import { Radii } from '@/constants/maple';
import { CYCLE_LENGTHS } from '@/lib/billing';
import { PAGE_GUTTER_PHONE } from '@/lib/layout';

import { LengthToggle } from './LengthToggle';
import { FreeCard, PlanCards } from './PlanCards';
import { C, Pill, type Pricing, STUDENT, usePricing } from './pricing-parts';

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

/**
 * Plans on a phone, under the app's own top bar: the heading, what payment keeps, and the laptop page's own plan cards one
 * below the other, each with its button (Edwin, 2 January 2027), then the Free plan. Written at the Accounting page's phone
 * sizes on its ground.
 */
export function PricingPhone() {
  const p = usePricing();
  return (
    <PageScroll style={s.root} contentContainerStyle={s.box}>
      <View style={s.page}>
        <Header p={p} />
        <Brings p={p} />
        <Pressable style={[s.card, s.mode]} onPress={p.browseFree} accessibilityRole="button">
          <Icon name="people" size={24} color={C.blue} />
          <View style={s.flex}>
            <Text style={s.cardTitle}>{p.modeLabel}</Text>
            <Text style={s.cardBody}>{p.modeBody}</Text>
          </View>
          <Icon name="arrowRight" size={20} color={C.muted} />
        </Pressable>
        <View>
          <Text style={s.planHead}>Choose Your Plan</Text>
          <Text style={s.planSub}>Get back to full learning and reach your goals faster.</Text>
        </View>
        {p.lengths ? <LengthToggle compact lengths={CYCLE_LENGTHS} value={p.cycle} onChange={p.setCycle} /> : null}
        <View style={s.plans}>
          <PlanCards p={p} side={false} />
        </View>
        <FreeCard p={p} side={false} />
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

  /** Room for the Most Popular mark, which stands on its card’s top edge. */
  plans: { marginTop: 12 },

  promises: { marginTop: 4, flexDirection: 'row', alignItems: 'center' },
  promise: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  promiseLine: { borderLeftWidth: 1, borderLeftColor: C.line },
  promiseText: { fontSize: 12, lineHeight: 16, color: C.ink },
});
