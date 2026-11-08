/**
 * The right column of a School Network feed (references 1–4): a school's card, people to connect with,
 * trending topics, suggested schools, upcoming events, network insights, a promo and teaching jobs.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { RailCard, SchoolCard } from '@/lib/network/feed';
import { trendLabel } from '@/lib/network/feed';

export interface RailActions {
  isFollowing: (name: string) => boolean;
  /** Follows a school by name; a real school card also passes its id, so it is saved. */
  follow: (name: string, school?: number) => void;
  isConnected: (name: string) => boolean;
  connect: (name: string) => void;
  isRemembered: (title: string) => boolean;
  remember: (title: string) => void;
  seeAll: (title: string) => void;
  open: (label: string) => void;
}

const CREST = 44;
const FACE = 40;
const PHOTO_H = 150;
const PROMO_H = 168;

function Head({ title, a }: { title: string; a: RailActions }) {
  return (
    <View style={s.head}>
      <Text style={s.headTitle} accessibilityRole="header">
        {title}
      </Text>
      <Tap onPress={() => a.seeAll(title)} role="link" label={`See all: ${title}`} style={s.link} hoverStyle={s.linkHover}>
        <Text style={s.linkText}>See All</Text>
      </Tap>
    </View>
  );
}

function School({ c, a }: { c: SchoolCard; a: RailActions }) {
  const following = a.isFollowing(c.name);
  return (
    <View style={[s.card, s.noPad]}>
      <View>
        <Image source={c.photo} style={s.photo} contentFit="cover" accessibilityLabel={`${c.name} campus`} />
        {c.featured ? <Text style={s.featured}>Featured School</Text> : null}
        <Image decorative source={c.crest} style={s.schoolCrest} contentFit="contain" />
      </View>
      <View style={s.schoolBody}>
        <View style={s.nameRow}>
          <Text style={s.schoolName}>{c.name}</Text>
          {c.verified ? <Icon name="verified" size={18} color={Maple.blue} /> : null}
        </View>
        <Text style={s.meta}>{`${c.kind} · ${c.place}`}</Text>
        <Text style={s.body}>{c.blurb}</Text>
        <View style={s.stats}>
          {c.stats.map((st) => (
            <View key={st.label} style={s.stat}>
              <Icon name={st.icon} size={22} color={Maple.navy} />
              <Text style={s.statText}>{`${st.value}\n${st.label}`}</Text>
            </View>
          ))}
        </View>
        <View style={s.buttons}>
          <View style={s.flex}>
            <Button label={c.action} icon="arrowRight" block onPress={() => a.open(c.go?.[c.action] ?? c.action)} />
          </View>
          {c.follow ? <Button label={following ? 'Following' : 'Follow'} icon={following ? 'check' : 'plus'} variant="secondary" onPress={() => a.follow(c.name, c.id)} /> : null}
        </View>
        <View style={s.links}>
          {c.links.map((l) => (
            <Tap key={l} onPress={() => a.open(c.go?.[l] ?? l)} role="link" label={l} style={s.link} hoverStyle={s.linkHover}>
              <Text style={s.linkText}>{l}</Text>
            </Tap>
          ))}
        </View>
      </View>
    </View>
  );
}

function Card({ c, a }: { c: RailCard; a: RailActions }) {
  switch (c.kind) {
    case 'school':
      return <School c={c.school} a={a} />;
    case 'people':
      return (
        <View style={s.card}>
          <Head title={c.title} a={a} />
          {c.people.map((p) => {
            const on = a.isConnected(p.name);
            return (
              <View key={p.name} style={s.row}>
                <Image decorative source={p.avatar} style={s.face} contentFit="cover" />
                <View style={s.flex}>
                  <Text style={s.rowTitle}>{p.name}</Text>
                  <Text style={s.meta}>{`${p.role} · ${p.place}`}</Text>
                </View>
                <Button label={on ? 'Invited' : 'Connect'} icon={on ? 'check' : 'person'} variant="secondary" compact onPress={() => a.connect(p.name)} />
              </View>
            );
          })}
        </View>
      );
    case 'trending':
      return (
        <View style={s.card}>
          <View style={s.head}>
            <Icon name="chart" size={20} color={Maple.navy} />
            <Text style={[s.headTitle, s.flex]} accessibilityRole="header">
              {c.title}
            </Text>
            <Tap onPress={() => a.seeAll(c.title)} role="link" label={`See all: ${c.title}`} style={s.link} hoverStyle={s.linkHover}>
              <Text style={s.linkText}>See All</Text>
            </Tap>
          </View>
          {c.tags.map((t) => (
            <Tap key={t.tag} onPress={() => a.open(t.tag)} role="link" label={`${t.tag}, ${trendLabel(t.posts)}`} style={s.trend} hoverStyle={s.linkHover}>
              <Text style={s.tag}>{t.tag}</Text>
              <Text style={s.meta}>{trendLabel(t.posts)}</Text>
            </Tap>
          ))}
        </View>
      );
    case 'suggested':
      return (
        <View style={s.card}>
          <Head title={c.title} a={a} />
          {c.schools.map((sc) => {
            const on = a.isFollowing(sc.name);
            return (
              <View key={sc.name} style={s.row}>
                <Image decorative source={sc.crest} style={s.crest} contentFit="contain" />
                <View style={s.flex}>
                  <View style={s.nameRow}>
                    <Text style={s.rowTitle}>{sc.name}</Text>
                    <Icon name="verified" size={14} color={Maple.blue} />
                  </View>
                  <Text style={s.meta}>{[sc.kind, sc.place].filter(Boolean).join(' · ')}</Text>
                  {sc.note ? <Text style={s.note}>{`+ ${sc.note}`}</Text> : null}
                </View>
                <Button label={on ? 'Following' : 'Follow'} icon={on ? 'check' : 'plus'} variant="secondary" compact onPress={() => a.follow(sc.name)} />
              </View>
            );
          })}
        </View>
      );
    case 'events':
      return (
        <View style={s.card}>
          <Head title={c.title} a={a} />
          {c.events.map((e) => {
            const on = a.isRemembered(e.title);
            return (
              <View key={e.title} style={s.row}>
                <View style={s.date}>
                  <Text style={s.month}>{e.month}</Text>
                  <Text style={s.day}>{e.day}</Text>
                </View>
                <View style={s.flex}>
                  <Text style={s.rowTitle}>{e.title}</Text>
                  <Text style={s.meta}>{e.by}</Text>
                </View>
                <Tap onPress={() => a.remember(e.title)} selected={on} label={on ? `${e.title} is in your calendar` : `Add ${e.title} to your calendar`} style={s.cal} hoverStyle={s.linkHover}>
                  <Icon name={on ? 'check' : 'calendar'} size={18} color={on ? Maple.successText : Maple.navy} />
                </Tap>
              </View>
            );
          })}
        </View>
      );
    case 'insights':
      return (
        <View style={s.card}>
          <Text style={s.headTitle} accessibilityRole="header">
            {c.title}
          </Text>
          <Text style={s.meta}>{c.sub}</Text>
          <View style={s.insights}>
            {c.stats.map((st) => (
              <View key={st.label} style={[s.insight, c.stats.length > 3 && s.insightHalf]}>
                <Icon name={st.icon} size={22} color={Maple.navy} />
                <Text style={c.stats.length === 3 ? s.kpiSmall : s.kpi} numberOfLines={1} adjustsFontSizeToFit>
                  {st.value}
                </Text>
                <Text style={s.meta}>{st.label}</Text>
                {st.change ? <Text style={s.up}>{`↗ ${st.change}`}</Text> : null}
              </View>
            ))}
          </View>
        </View>
      );
    case 'promo':
      return (
        <View style={[s.card, s.promo]}>
          {c.art ? <Image decorative source={c.art} style={s.promoArt} contentFit="cover" /> : null}
          {c.art ? (
            <LinearGradient colors={[Maple.goldTint, Maple.goldTint, 'transparent']} locations={[0, 0.45, 0.75]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
          ) : null}
          <View style={[s.promoText, !c.art && s.promoFull]}>
            {c.icon ? <Icon name={c.icon} size={30} color={Maple.gold} /> : null}
            {c.eyebrow ? <Text style={s.eyebrow}>{c.eyebrow}</Text> : null}
            <Text style={s.promoTitle}>{c.title}</Text>
            <Text style={s.body}>{c.body}</Text>
            <View style={s.promoAction}>
              <Button label={c.action} icon={c.icon && !c.eyebrow ? 'edit' : 'arrowRight'} onPress={() => a.open(c.action)} />
            </View>
          </View>
        </View>
      );
    case 'pathway':
      return (
        <View style={s.card}>
          <Text style={s.headTitle} accessibilityRole="header">
            {c.title}
          </Text>
          {c.steps.map((st, i) => (
            <View key={st.label}>
              {i > 0 ? <Icon name="arrowDown" size={16} color={Maple.gold} /> : null}
              <View style={s.row}>
                {st.crest ? <Image decorative source={st.crest} style={s.crest} contentFit="contain" /> : (
                  <View style={s.jobIcon}>
                    <Icon name={st.icon} size={18} color={Maple.navy} />
                  </View>
                )}
                <View style={s.flex}>
                  <Text style={s.rowTitle}>{st.label}</Text>
                  <Text style={s.meta}>{st.sub}</Text>
                </View>
              </View>
            </View>
          ))}
        </View>
      );
    case 'checks':
      return (
        <View style={s.card}>
          <Text style={s.headTitle} accessibilityRole="header">
            {c.title}
          </Text>
          {c.items.map((it) => (
            <View key={it} style={s.check}>
              <Icon name="check" size={16} color={Maple.successText} />
              <Text style={s.body}>{it}</Text>
            </View>
          ))}
        </View>
      );
    case 'jobs':
      return (
        <View style={s.card}>
          <Head title={c.title} a={a} />
          {c.jobs.map((j) => (
            <Tap key={j.title} onPress={() => a.open(j.title)} role="link" label={[j.title, j.school, j.place].filter(Boolean).join(', ')} style={s.job} hoverStyle={s.linkHover}>
              <View style={s.jobIcon}>
                <Icon name="briefcase" size={18} color={Maple.navy} />
              </View>
              <View style={s.flex}>
                <Text style={s.rowTitle}>{j.title}</Text>
                <Text style={s.meta}>{[j.school, j.place].filter(Boolean).join(' · ')}</Text>
              </View>
              <Icon name="chevronRight" size={18} color={Maple.secondary} />
            </Tap>
          ))}
        </View>
      );
  }
}

export function RailCards({ cards, a }: { cards: readonly RailCard[]; a: RailActions }) {
  return (
    <>
      {cards.map((c, i) => (
        <Card key={i} c={c} a={a} />
      ))}
    </>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  card: { backgroundColor: Maple.surface, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, padding: Space.md, gap: Space.sm, overflow: 'hidden' },
  noPad: { padding: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  headTitle: { ...TypeScale.sectionTitle, color: Maple.navy, flex: 1 },
  link: { minHeight: 28, justifyContent: 'center', paddingHorizontal: Space.xxs, borderRadius: Radii.control },
  linkHover: { backgroundColor: Maple.blueSoft },
  linkText: { ...TypeScale.label, color: Maple.blueText, fontWeight: '600' },
  meta: { ...TypeScale.meta, color: Maple.secondary },
  body: { ...TypeScale.bodySecondary, color: Maple.body },
  photo: { width: '100%', height: PHOTO_H },
  featured: { ...TypeScale.meta, position: 'absolute', top: Space.sm, left: Space.sm, color: Maple.navy, fontWeight: '700', backgroundColor: Maple.goldSoft, paddingHorizontal: Space.sm, paddingVertical: 3, borderRadius: Radii.control, overflow: 'hidden' },
  schoolCrest: { position: 'absolute', left: Space.md, bottom: -28, width: 64, height: 64, borderRadius: Radii.pill, backgroundColor: Maple.surface, borderWidth: 3, borderColor: Maple.surface },
  schoolBody: { padding: Space.md, paddingTop: Space.xl, gap: Space.xs },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, flexWrap: 'wrap' },
  schoolName: { ...TypeScale.sectionTitle, color: Maple.navy },
  stats: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: Space.xs },
  stat: { flex: 1, alignItems: 'center', gap: Space.xxs },
  statText: { ...TypeScale.meta, color: Maple.navy, textAlign: 'center', fontWeight: '600' },
  buttons: { flexDirection: 'row', gap: Space.xs },
  links: { flexDirection: 'row', justifyContent: 'space-around', marginTop: Space.xxs },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.xxs },
  face: { width: FACE, height: FACE, borderRadius: Radii.pill },
  crest: { width: CREST, height: CREST, borderRadius: Radii.pill, backgroundColor: Maple.blueSoft },
  rowTitle: { ...TypeScale.label, color: Maple.navy, fontWeight: '700' },
  note: { ...TypeScale.meta, color: Maple.secondary },
  trend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32, paddingHorizontal: Space.xxs, borderRadius: Radii.control },
  tag: { ...TypeScale.label, color: Maple.navy, fontWeight: '700' },
  date: { width: 46, alignItems: 'center', paddingVertical: Space.xxs, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border },
  month: { ...TypeScale.meta, color: Maple.secondary, fontWeight: '600' },
  day: { ...TypeScale.sectionTitle, color: Maple.navy },
  cal: { width: 36, height: 36, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, alignItems: 'center', justifyContent: 'center' },
  insights: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  insightHalf: { flexBasis: '47%' },
  insight: { flex: 1, padding: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, gap: 2 },
  kpi: { ...TypeScale.kpi, color: Maple.navy },
  kpiSmall: { ...TypeScale.sectionTitle, color: Maple.navy },
  up: { ...TypeScale.meta, color: Maple.successText, fontWeight: '600' },
  promo: { minHeight: PROMO_H, padding: 0, backgroundColor: Maple.goldTint, borderColor: Maple.goldSoft },
  promoArt: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '55%' },
  promoText: { padding: Space.md, gap: Space.xs, maxWidth: '62%' },
  promoFull: { maxWidth: '100%' },
  eyebrow: { ...TypeScale.meta, color: Maple.warningText, fontWeight: '700' },
  check: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 26 },
  promoTitle: { ...TypeScale.displayCard, color: Maple.navy },
  promoAction: { alignSelf: 'flex-start', marginTop: Space.xxs },
  job: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 52, paddingHorizontal: Space.xxs, borderRadius: Radii.control },
  jobIcon: { width: 40, height: 40, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, alignItems: 'center', justifyContent: 'center' },
});
