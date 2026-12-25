/**
 * What sits under the plans on the institutional pricing page: Compare Plans, Full Features, How It Works and FAQs.
 * In its own file so it loads after the top of the page (`npm run check:bundle`).
 */
import { LinearGradient } from 'expo-linear-gradient';
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple } from '@/constants/maple';
import type { IconName } from '@/lib/icons';
import type { PricingData } from './InstitutionPricing';
import { shared, startSchool } from './pricing-shared';

const NAVY = Maple.navyDeep;
const INK = Maple.navy;
const BODY = Maple.body;
const MUTED = Maple.faint;
const BLUE = Maple.blue;
const LINE = Maple.blueSelected;
const GREEN = Maple.successText;
const WHITE = Maple.surface;

type Tab = 'compare' | 'features' | 'how' | 'faqs';
const TABS: readonly { key: Tab; label: string; icon: IconName }[] = [
  { key: 'compare', label: 'Compare Plans', icon: 'columns' },
  { key: 'features', label: 'Full Features', icon: 'list' },
  { key: 'how', label: 'How It Works', icon: 'clock' },
  { key: 'faqs', label: 'FAQs', icon: 'help' },
];

function Cell({ v }: { v: boolean | string }) {
  if (v === true) return <Icon name="tick" size={16} color={GREEN} />;
  if (v === false) return <Text style={s.dash}>—</Text>;
  return <Text style={s.cellText}>{v}</Text>;
}

/** The complete comparison, one expandable category at a time. */
function Compare({ d, phone }: { d: PricingData; phone: boolean }) {
  const [open, setOpen] = useState<readonly string[]>([d.comparison[0].title]);
  const toggle = (t: string) => setOpen(open.includes(t) ? open.filter((x) => x !== t) : [...open, t]);
  return (
    <View style={s.table}>
      <View style={[s.tr, s.th]}>
        <Text style={[s.thText, s.featureCol]}>Feature</Text>
        {d.planVersions.map((p) => (
          <Text key={p.planId} style={[s.thText, s.planCol, phone && s.planColP]}>
            {phone ? p.name.replace('Maple ', '') : p.name}
          </Text>
        ))}
      </View>
      {d.comparison.map((c) => {
        const on = open.includes(c.title);
        return (
          <View key={c.title}>
            <Pressable style={s.cat} onPress={() => toggle(c.title)} accessibilityRole="button" accessibilityState={{ expanded: on }}>
              <Text style={s.catText}>{c.title}</Text>
              <Icon name={on ? 'chevronDown' : 'chevronRight'} size={16} color={NAVY} />
            </Pressable>
            {on
              ? c.rows.map(([label, ...cells]) => (
                  <View key={label} style={s.tr}>
                    <Text style={[s.rowText, s.featureCol]}>{label}</Text>
                    {cells.map((v, i) => (
                      <View key={d.planVersions[i].planId} style={[s.planCol, phone && s.planColP]}>
                        <Cell v={v} />
                      </View>
                    ))}
                  </View>
                ))
              : null}
          </View>
        );
      })}
    </View>
  );
}

function Features({ d, phone }: { d: PricingData; phone: boolean }) {
  const p = d.institutionPricing;
  return (
    <View style={[s.split, phone && s.splitP]}>
      <View style={s.panel}>
        <Text style={s.panelTitle}>One platform instead of many systems</Text>
        {p.oneOf.map((x) => (
          <View key={x} style={shared.feature}>
            <Icon name="tick" size={15} color={GREEN} />
            <Text style={s.panelText}>{x}</Text>
          </View>
        ))}
      </View>
      <View style={s.panel}>
        <Text style={s.panelTitle}>Grow with the School Network</Text>
        <Text style={shared.small}>Every subscribed, verified school can be discovered by independent Maple learners and teachers.</Text>
        {p.network.map((x) => (
          <View key={x} style={shared.feature}>
            <Icon name="tick" size={15} color={GREEN} />
            <Text style={s.panelText}>{x}</Text>
          </View>
        ))}
        <Text style={s.note}>Families and teachers browse privately: your school sees totals, and contact details only when someone asks you to get in touch. Maple never promises admissions.</Text>
      </View>
    </View>
  );
}

function How({ d, phone }: { d: PricingData; phone: boolean }) {
  return (
    <View style={[s.steps, phone && s.stepsP]}>
      {d.institutionPricing.steps.map((x, i) => (
        <View key={x.title} style={[s.stepCard, phone ? null : s.stepD]}>
          <Text style={s.stepNum}>{i + 1}</Text>
          <Text style={s.panelTitle}>{x.title}</Text>
          <Text style={shared.small}>{x.sub}</Text>
        </View>
      ))}
    </View>
  );
}

function Faqs({ d }: { d: PricingData }) {
  const [open, setOpen] = useState<string | null>(d.institutionPricing.faqs[0].q);
  return (
    <View style={s.faqs}>
      {d.institutionPricing.faqs.map((f) => {
        const on = open === f.q;
        return (
          <View key={f.q} style={s.faq}>
            <Pressable style={s.faqHead} onPress={() => setOpen(on ? null : f.q)} accessibilityRole="button" accessibilityState={{ expanded: on }}>
              <Text style={s.faqQ}>{f.q}</Text>
              <Icon name={on ? 'minus' : 'plus'} size={16} color={NAVY} />
            </Pressable>
            {on ? <Text style={s.faqA}>{f.a}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

function FinalCta({ phone }: { phone: boolean }) {
  return (
    <View style={[s.final, phone && s.finalP]}>
      <LinearGradient colors={[Maple.blueSoft, Maple.blueSoft]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={shared.flex}>
        <Text style={[s.finalTitle, phone && s.finalTitleP]}>Your School. Your Identity. Powered by Maple.</Text>
        <Text style={shared.small}>Start with any plan; every plan is a complete digital school.</Text>
      </View>
      <View style={shared.ctas}>
        <Pressable style={shared.ctaPrimary} onPress={startSchool} accessibilityRole="button">
          <Text style={shared.ctaPrimaryText}>Launch Your Digital School</Text>
        </Pressable>
        <Pressable style={shared.ctaGhost} onPress={() => router.push('/help' as Href)} accessibilityRole="link">
          <Text style={shared.ctaGhostText}>Talk to Maple</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Compare Plans, Full Features, How It Works and FAQs, one at a time, then the closing call to action. */
export function PricingDetails({ d, phone = false }: { d: PricingData; phone?: boolean }) {
  const [tab, setTab] = useState<Tab>('compare');
  return (
    <View style={[s.details, phone && s.detailsP]}>
      <View style={[s.tabs, phone && s.tabsP]} accessibilityRole="tablist">
        {TABS.map((t) => {
          const on = tab === t.key;
          return (
            <Pressable key={t.key} style={s.tab} onPress={() => setTab(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Icon name={t.icon} size={16} color={on ? BLUE : INK} />
              <Text style={[s.tabText, on && s.tabOn]}>{t.label}</Text>
              {on ? <View style={s.tabLine} /> : null}
            </Pressable>
          );
        })}
      </View>
      {tab === 'compare' ? <Compare d={d} phone={phone} /> : null}
      {tab === 'features' ? <Features d={d} phone={phone} /> : null}
      {tab === 'how' ? <How d={d} phone={phone} /> : null}
      {tab === 'faqs' ? <Faqs d={d} /> : null}
      <FinalCta phone={phone} />
    </View>
  );
}

const s = StyleSheet.create({
  details: { gap: 18, paddingHorizontal: 36, paddingTop: 14, paddingBottom: 40 },
  detailsP: { paddingHorizontal: 0, paddingTop: 0 },
  tabs: { flexDirection: 'row', alignSelf: 'center', gap: 14, borderBottomWidth: 1, borderBottomColor: LINE },
  tabsP: { alignSelf: 'stretch', flexWrap: 'wrap', gap: 4 },
  tab: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12 },
  tabText: { fontSize: 13.5, color: INK },
  tabOn: { fontWeight: '700', color: BLUE },
  tabLine: { position: 'absolute', left: 4, right: 4, bottom: -1, height: 3, borderRadius: 2, backgroundColor: BLUE },
  table: { overflow: 'hidden', borderRadius: 16, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  tr: { flexDirection: 'row', alignItems: 'center', minHeight: 42, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: Maple.border },
  th: { borderTopWidth: 0, backgroundColor: Maple.blueSoft },
  thText: { fontSize: 13, fontWeight: '700', color: NAVY },
  featureCol: { flex: 1, paddingRight: 8 },
  planCol: { width: 180, alignItems: 'center', textAlign: 'center' },
  planColP: { width: 64 },
  cat: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: LINE, backgroundColor: Maple.blueSoft },
  catText: { flex: 1, fontSize: 14, fontWeight: '700', color: NAVY },
  rowText: { fontSize: 13, color: INK },
  cellText: { fontSize: 12.5, fontWeight: '600', color: NAVY, textAlign: 'center' },
  dash: { fontSize: 14, color: MUTED },
  split: { flexDirection: 'row', gap: 16 },
  splitP: { flexDirection: 'column' },
  panel: { flex: 1, gap: 10, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  panelTitle: { fontSize: 16, fontWeight: '700', color: NAVY },
  panelText: { flexShrink: 1, fontSize: 13.5, color: INK },
  note: { marginTop: 4, fontSize: 12.5, lineHeight: 17, color: BODY },
  steps: { flexDirection: 'row', gap: 14 },
  stepsP: { flexDirection: 'column' },
  stepCard: { gap: 6, padding: 18, borderRadius: 16, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  stepD: { flex: 1 },
  stepNum: { width: 30, height: 30, overflow: 'hidden', borderRadius: 15, fontSize: 14, fontWeight: '700', lineHeight: 30, textAlign: 'center', color: WHITE, backgroundColor: BLUE },
  faqs: { gap: 8 },
  faq: { borderRadius: 16, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  faqHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 16 },
  faqQ: { flex: 1, fontSize: 14, fontWeight: '600', color: NAVY },
  faqA: { paddingHorizontal: 16, paddingBottom: 14, fontSize: 13.5, lineHeight: 20, color: INK },
  final: { flexDirection: 'row', alignItems: 'center', gap: 20, overflow: 'hidden', padding: 26, borderRadius: 16, borderWidth: 1, borderColor: LINE },
  finalP: { flexDirection: 'column', alignItems: 'stretch', padding: 20 },
  finalTitle: { fontSize: 22, fontWeight: '800', color: NAVY },
  finalTitleP: { fontSize: 19 },
});
