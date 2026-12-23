/**
 * The learner's School Network home (the Nov 2026 "Learn · Ask · Answer · Explore Together" design):
 * a hero, quick actions, their class, the level feed with teacher questions first, and today's
 * learning with badges. Desktop draws inside the network's navy frame; phones get one column.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { type Href, router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { PageScroll } from '@/components/shell/PageScroll';
import { Button, type TabItem, Tabs, Tap, usePageTitle } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';
import { type FeedTab, feedFor, type LearnerNetworkHome, todayProgress } from '@/lib/network/learner-home';

import { AnswerSheet, FeedCard, ReportSheet } from './FeedCards';
import { type NetNavItem, NetworkFrame } from './NetworkFrame';
import { type LearnerNetwork, type NetworkOps, useLearnerNetwork } from './useLearnerNetwork';

const RIGHT_RAIL = 300;
const HERO_H = 220;
const HERO_H_PHONE = 180;
const FACE = 34;
const RING = 96;
const RING_STROKE = 10;

function navFor(home: LearnerNetworkHome): readonly NetNavItem[] {
  return [
    { key: 'home', label: 'Home', icon: 'home', href: '/network/learning' },
    { key: 'feed', label: 'Network Feed', icon: 'globe', href: '/network' },
    { key: 'learning', label: 'My Learning', icon: 'book', href: '/' },
    { key: 'questions', label: 'Questions', icon: 'help', href: '/network', count: home.openQuestions },
    { key: 'projects', label: 'Projects', icon: 'folder', href: '/learn/projects' },
    { key: 'class', label: 'My Class', icon: 'people', href: '/learn/course' },
    { key: 'groups', label: 'Study Groups', icon: 'chat', href: '/learn/squads' },
    { key: 'resources', label: 'Resources', icon: 'doc', href: '/learn/library' },
    { key: 'events', label: 'Events', icon: 'calendar', href: '/learn/live' },
    { key: 'schools', label: 'Explore Schools', icon: 'building', href: '/learn/schools' },
    { key: 'achievements', label: 'Achievements', icon: 'award', href: '/learn/passport' },
  ];
}

const TILES: readonly { label: string; icon: IconName; bg: string; fg: string; go: (x: LearnerNetwork) => void }[] = [
  { label: 'Answer a Question', icon: 'edit', bg: Maple.blueSoft, fg: Maple.blueText, go: (x) => x.setTab('questions') },
  { label: 'Ask a Question', icon: 'help', bg: Maple.warningSoft, fg: Maple.warningText, go: (x) => x.openAsk() },
  { label: 'My Projects', icon: 'folder', bg: Maple.successSoft, fg: Maple.successText, go: () => router.push('/learn/projects' as Href) },
  { label: 'Study Group', icon: 'people', bg: Palette.teal100b, fg: Palette.teal900, go: () => router.push('/learn/squads' as Href) },
  { label: 'Explore Resources', icon: 'book', bg: Maple.blueSelected, fg: Maple.blueText, go: () => router.push('/learn/library' as Href) },
];

function tabs(home: LearnerNetworkHome): readonly TabItem<FeedTab>[] {
  return [
    { key: 'for-me', label: 'For Me' },
    { key: 'questions', label: 'Questions', count: home.questionsForMe },
    { key: 'projects', label: 'Projects' },
    { key: 'resources', label: 'Resources' },
  ];
}

function Hero({ x, phone }: { x: LearnerNetwork; phone: boolean }) {
  const titleType = usePageTitle();
  return (
    <View style={[s.hero, phone && s.heroP]}>
      <Image source={x.home.hero} style={[s.heroPhoto, phone && s.heroPhotoP]} contentFit="cover" accessibilityLabel={`A smiling ${x.home.learner.level} learner raising a pencil beside a laptop`} />
      <LinearGradient colors={[Maple.navy, Maple.navy, 'transparent']} locations={[0, 0.4, 0.72]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      <View style={[s.heroText, phone && s.heroTextP]}>
        <Text style={phone ? s.heroTitleP : [s.heroTitle, titleType]} {...PAGE_TITLE}>
          {'Learn · Ask · Answer ·\n'}
          <Text style={s.gold}>Explore Together</Text>
        </Text>
        <Text style={[s.heroSub, phone && s.heroSubP]}>{`A safe learning space for ${x.home.learner.level} learners to ask questions, answer, work on projects and grow together.`}</Text>
      </View>
    </View>
  );
}

function QuickActions({ x, phone }: { x: LearnerNetwork; phone: boolean }) {
  const tiles = TILES.map((t) => (
    <Tap key={t.label} onPress={() => t.go(x)} label={t.label} style={[s.tile, phone ? s.tileP : s.tileGrow, { backgroundColor: t.bg }]} hoverStyle={s.tileHover}>
      <Icon name={t.icon} size={24} color={t.fg} />
      <Text style={[s.tileText, { color: t.fg }]}>{t.label}</Text>
    </Tap>
  ));
  if (phone)
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tilesP}>
        {tiles}
      </ScrollView>
    );
  return <View style={s.tiles}>{tiles}</View>;
}

function MyClass({ x }: { x: LearnerNetwork }) {
  const { classmates } = x.home;
  return (
    <View style={s.card}>
      <View style={s.cardHead}>
        <View style={s.flex}>
          <Text style={s.cardTitle} accessibilityRole="header">
            {x.home.className}
          </Text>
          <Text style={s.meta}>{x.home.school}</Text>
        </View>
        <Button label="Go to Class" icon="arrowRight" compact onPress={() => router.push('/learn/course' as Href)} />
      </View>
      {classmates.faces.length > 0 ? (
        <View style={s.faces} accessible accessibilityLabel={`${classmates.faces.length + classmates.more} classmates`}>
          {classmates.faces.map((f, i) => (
            <Image key={i} decorative source={f} style={[s.face, i > 0 && s.faceOverlap]} contentFit="cover" />
          ))}
          <View style={[s.face, s.faceOverlap, s.faceMore]}>
            <Text style={s.faceMoreText}>{`+${classmates.more}`}</Text>
          </View>
        </View>
      ) : x.home.teacher ? (
        <View style={s.check}>
          <Icon name="person" size={14} color={Maple.secondary} />
          <Text style={s.checkText}>{`Taught by ${x.home.teacher}`}</Text>
        </View>
      ) : null}
    </View>
  );
}

function Feed({ x, phone }: { x: LearnerNetwork; phone: boolean }) {
  return (
    <View style={s.feed}>
      <Tabs items={tabs(x.home)} active={x.tab} onChange={x.setTab} scroll={phone} label="Network feed" />
      {feedFor(x.home.feed, x.tab).map((item) => (
        <FeedCard key={item.id} item={item} x={x} phone={phone} />
      ))}
    </View>
  );
}

function Ring({ done, total }: { done: number; total: number }) {
  const r = (RING - RING_STROKE) / 2;
  const c = 2 * Math.PI * r;
  return (
    <View style={s.ring} accessible accessibilityLabel={`${done} of ${total} activities done today`}>
      <Svg width={RING} height={RING}>
        <Circle cx={RING / 2} cy={RING / 2} r={r} stroke={Maple.blueSelected} strokeWidth={RING_STROKE} fill="none" />
        <Circle
          cx={RING / 2}
          cy={RING / 2}
          r={r}
          stroke={Maple.blue}
          strokeWidth={RING_STROKE}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${(c * done) / Math.max(total, 1)} ${c}`}
          transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
        />
      </Svg>
      <View style={s.ringText}>
        <Text style={s.ringNum}>{`${done} of ${total}`}</Text>
        <Text style={s.meta}>activities</Text>
      </View>
    </View>
  );
}

function LearningSpace({ x }: { x: LearnerNetwork }) {
  const p = todayProgress(x.home.today);
  return (
    <View style={s.card}>
      <Text style={s.cardTitle} accessibilityRole="header">
        Today’s Learning Space
      </Text>
      <View style={s.space}>
        <Ring done={p.done} total={p.total} />
        <View style={s.flex}>
          {x.home.today.map((t) => (
            <View key={t.label} style={s.check}>
              <Icon name={t.done ? 'check' : 'target'} size={14} color={t.done ? Maple.successText : Maple.faint} />
              <Text style={[s.checkText, !t.done && s.meta]}>{t.label}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

function Badges({ x }: { x: LearnerNetwork }) {
  return (
    <View style={s.card}>
      <View style={s.cardHead}>
        <Text style={[s.cardTitle, s.flex]} accessibilityRole="header">
          My Badges
        </Text>
        <Button label="See All" variant="tertiary" compact onPress={() => router.push('/learn/passport' as Href)} />
      </View>
      <View style={s.badges}>
        {x.home.badges.map((b) => (
          <View key={b.label} style={s.badge} accessible accessibilityLabel={b.earned ? b.label : `${b.label}, not earned yet`}>
            <View style={[s.badgeIcon, !b.earned && s.badgeLocked]}>
              <Icon name={b.icon} size={22} color={b.earned ? Maple.gold : Maple.faint} />
            </View>
            <Text style={[s.badgeText, !b.earned && s.meta]}>{b.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

interface HomeProps {
  home: LearnerNetworkHome;
  ops?: NetworkOps;
}

export function LearnerNetworkDesk({ home, ops }: HomeProps) {
  const x = useLearnerNetwork(home, ops);
  const person = { name: home.learner.short, role: home.learner.level, avatar: home.learner.avatar };
  const onNav = (item: NetNavItem) => (item.key === 'questions' ? x.setTab('questions') : item.key === 'home' ? x.setTab('for-me') : router.push(item.href as Href));
  return (
    <NetworkFrame person={person} sections={[{ items: navFor(home) }]} active={x.tab === 'questions' ? 'questions' : 'home'} search="Search lessons, questions, resources…" onNav={onNav}>
      <View style={s.columns}>
        <View style={s.mainCol}>
          <Hero x={x} phone={false} />
          <QuickActions x={x} phone={false} />
          <MyClass x={x} />
          <Feed x={x} phone={false} />
        </View>
        <View style={s.rightCol}>
          <LearningSpace x={x} />
          <Badges x={x} />
        </View>
      </View>
      <AnswerSheet x={x} />
      <ReportSheet x={x} />
    </NetworkFrame>
  );
}

export function LearnerNetworkPhone({ home, ops, avatar }: HomeProps & { avatar?: number }) {
  const x = useLearnerNetwork(home, ops);
  return (
    <View style={s.phone}>
      <PageScroll contentContainerStyle={s.phonePage}>
        <Hero x={x} phone />
        <QuickActions x={x} phone />
        <MyClass x={x} />
        <Feed x={x} phone />
        <LearningSpace x={x} />
        <Badges x={x} />
      </PageScroll>
      <AnswerSheet x={x} />
      <ReportSheet x={x} />
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  columns: { flexDirection: 'row', gap: Space.lg, alignItems: 'flex-start' },
  mainCol: { flex: 1, gap: Space.lg, minWidth: 0 },
  rightCol: { width: RIGHT_RAIL, gap: Space.lg },
  hero: { height: HERO_H, borderRadius: Radii.panel, overflow: 'hidden', backgroundColor: Maple.navy, justifyContent: 'center' },
  heroP: { height: HERO_H_PHONE },
  heroPhoto: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '62%' },
  heroPhotoP: { width: '70%' },
  heroText: { paddingHorizontal: Space.xxl, maxWidth: 560 },
  heroTextP: { paddingHorizontal: Space.lg, maxWidth: 260 },
  heroTitle: { ...TypeScale.displayTitle, color: Maple.white },
  // On a phone the headline shares the banner with a photograph, so it keeps the size that fits its 260 column.
  heroTitleP: { ...TypeScale.displayCard, color: Maple.white },
  gold: { color: Maple.goldSoft, fontStyle: 'italic' },
  heroSub: { ...TypeScale.body, color: Maple.onBlueMuted, marginTop: Space.sm, maxWidth: 420 },
  heroSubP: { ...TypeScale.meta, color: Maple.onBlueMuted },
  tiles: { flexDirection: 'row', gap: Space.sm },
  tilesP: { gap: Space.sm, paddingRight: Space.md },
  tileGrow: { flex: 1 },
  tile: { minHeight: 96, borderRadius: Radii.card, alignItems: 'center', justifyContent: 'center', gap: Space.xs, padding: Space.sm },
  tileP: { width: 112 },
  tileHover: { opacity: 0.85 },
  tileText: { ...TypeScale.label, fontWeight: '600', textAlign: 'center' },
  card: { backgroundColor: Maple.surface, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, padding: Space.md, gap: Space.sm },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  cardTitle: { ...TypeScale.cardTitle, color: Maple.navy, fontWeight: '700' },
  meta: { ...TypeScale.meta, color: Maple.secondary },
  faces: { flexDirection: 'row', alignItems: 'center' },
  face: { width: FACE, height: FACE, borderRadius: Radii.pill, borderWidth: 2, borderColor: Maple.surface },
  faceOverlap: { marginLeft: -Space.xs },
  faceMore: { backgroundColor: Maple.blue, alignItems: 'center', justifyContent: 'center' },
  faceMoreText: { ...TypeScale.meta, color: Maple.white, fontWeight: '700' },
  feed: { gap: Space.md },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  ringText: { position: 'absolute', alignItems: 'center' },
  ringNum: { ...TypeScale.label, color: Maple.navy, fontWeight: '700' },
  space: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  check: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 24 },
  checkText: { ...TypeScale.meta, color: Maple.body },
  badges: { flexDirection: 'row', justifyContent: 'space-between', gap: Space.xs },
  badge: { flex: 1, alignItems: 'center', gap: Space.xxs },
  badgeIcon: { width: 48, height: 48, borderRadius: Radii.pill, backgroundColor: Maple.goldTint, alignItems: 'center', justifyContent: 'center' },
  badgeLocked: { backgroundColor: Maple.canvas },
  badgeText: { ...TypeScale.meta, color: Maple.body, textAlign: 'center' },
  phone: { flex: 1, backgroundColor: Maple.canvas },
  phonePage: { padding: Space.md, gap: Space.md },
});
