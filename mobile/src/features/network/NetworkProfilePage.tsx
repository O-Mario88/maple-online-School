/**
 * A school's public School Network profile (reference 6's institution page): the campus banner with its
 * crest, name, verified mark, Apply Now and Follow; the profile's tabs; and School Highlights and Latest
 * Updates beside them. Every tab shows the school's own content. (Schools edit this profile at
 * /admin/school-profile.)
 */
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { PageScroll } from '@/components/shell/PageScroll';
import { Button, IconButton, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { LearnerPhoneTop } from '@/features/learner/dashboard/DashPhone';
import type { FeedHome, FeedPost } from '@/lib/network/feed';
import { PROFILE_TABS, type ProfileTab, type SchoolProfile } from '@/lib/network/profile';

import { PostCard } from './feed/PostCard';
import { NetworkFrame } from './NetworkFrame';

const BANNER_H = 220;
const BANNER_H_PHONE = 150;
const CREST = 96;
const RIGHT_RAIL = 340;
const GALLERY_TILE = 180;

type Ids = readonly string[];
const flip = (ids: Ids, id: string): Ids => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
/** Real builds: what Follow, Like and Save send to the API (each resolves false when it couldn't). */
export interface ProfileOps {
  follow: (on: boolean) => Promise<boolean>;
  react: (p: FeedPost, kind: 'like' | 'save', on: boolean) => Promise<boolean>;
}

const marked = (posts: readonly FeedPost[], on: (p: FeedPost) => boolean | undefined): Ids => posts.filter(on).map((p) => p.id);

function useProfile(sp: SchoolProfile, ops?: ProfileOps) {
  const [tab, setTab] = useState<ProfileTab>('overview');
  const [following, setFollowing] = useState(sp.following ?? false);
  const [liked, setLiked] = useState<Ids>(() => marked(sp.posts, (p) => p.liked));
  const [saved, setSaved] = useState<Ids>(() => marked(sp.posts, (p) => p.saved));
  const [remembered, setRemembered] = useState<Ids>([]);
  const apply = () => router.push((sp.id ? `/learn/apply?school=${sp.id}` : '/learn/apply') as Href);
  const toggleFollow = () => {
    const on = !following;
    setFollowing(on);
    void ops?.follow(on).then((ok) => (ok ? undefined : setFollowing(!on)));
  };
  /** Flips a post's like or save at once; real builds save it and flip it back if that fails. */
  const mark = (set: (f: (ids: Ids) => Ids) => void, ids: Ids, p: FeedPost, kind: 'like' | 'save') => {
    set((x) => flip(x, p.id));
    void ops?.react(p, kind, !ids.includes(p.id)).then((ok) => (ok ? undefined : set((x) => flip(x, p.id))));
  };
  const actions = (p: FeedPost) => ({
    liked: liked.includes(p.id),
    saved: saved.includes(p.id),
    following,
    onLike: () => mark(setLiked, liked, p, 'like'),
    onSave: () => mark(setSaved, saved, p, 'save'),
    onFollow: toggleFollow,
    onComment: () => router.push('/network' as Href),
    onShare: () => router.push('/network' as Href),
    onReport: () => router.push('/report-concern' as Href),
    onAnswer: () => router.push('/network' as Href),
    onOpen: () => router.push('/learn/library' as Href),
    onAction: apply,
  });
  return {
    tab,
    setTab,
    following,
    toggleFollow,
    apply,
    actions,
    isRemembered: (t: string) => remembered.includes(t),
    remember: (t: string) => setRemembered((r) => flip(r, t)),
  };
}

type P = ReturnType<typeof useProfile>;

function Header({ sp, x, phone }: { sp: SchoolProfile; x: P; phone: boolean }) {
  return (
    <View style={s.card}>
      <Image source={sp.banner} style={{ width: '100%', height: phone ? BANNER_H_PHONE : BANNER_H }} contentFit="cover" accessibilityLabel={`${sp.name} campus`} />
      <View style={[s.headRow, phone && s.headRowP]}>
        <Image decorative source={sp.crest} style={s.crest} contentFit="contain" />
        <View style={s.flex}>
          <View style={s.nameRow}>
            <Text style={s.name} accessibilityRole="header">
              {sp.name}
            </Text>
            {sp.verified ? (
              <View style={s.verified}>
                <Icon name="verified" size={16} color={Maple.blue} />
                <Text style={s.verifiedText}>Verified</Text>
              </View>
            ) : null}
          </View>
          <Text style={s.meta}>{`${sp.kind} · ${sp.place}`}</Text>
        </View>
        <View style={s.headActions}>
          <Button label="Apply Now" icon="edit" variant="accent" onPress={x.apply} />
          <Button label={x.following ? 'Following' : 'Follow'} icon={x.following ? 'check' : undefined} variant="secondary" onPress={x.toggleFollow} />
          <IconButton icon="more" label="Report this school" onPress={() => router.push('/report-concern' as Href)} />
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs} accessibilityRole="tablist">
        {PROFILE_TABS.map((t) => {
          const on = t.key === x.tab;
          return (
            <Tap key={t.key} onPress={() => x.setTab(t.key)} role="tab" selected={on} label={t.label} style={[s.tab, on && s.tabOn]} hoverStyle={s.hover}>
              <Text style={[s.tabText, on && s.tabTextOn]}>{t.label}</Text>
            </Tap>
          );
        })}
      </ScrollView>
    </View>
  );
}

function About({ sp, phone }: { sp: SchoolProfile; phone: boolean }) {
  return (
    <View style={[s.card, s.pad, phone ? undefined : s.aboutRow]}>
      <View style={s.flex}>
        <Text style={s.sectionTitle} accessibilityRole="header">
          {sp.about.title}
        </Text>
        <Text style={s.body}>{sp.about.body}</Text>
        <View style={s.chips}>
          {sp.about.chips.map((c) => (
            <View key={c.label} style={s.chip}>
              <Icon name={c.icon} size={14} color={Maple.navy} />
              <Text style={s.chipText}>{c.label}</Text>
            </View>
          ))}
        </View>
      </View>
      <Image decorative source={sp.about.photo} style={phone ? s.aboutPhotoP : s.aboutPhoto} contentFit="cover" />
    </View>
  );
}

function Lists({ sp, x }: { sp: SchoolProfile; x: P }) {
  if (x.tab === 'programs')
    return (
      <View style={[s.card, s.pad]}>
        {sp.programs.map((p) => (
          <View key={p.title} style={s.item}>
            <Text style={s.itemTitle}>{p.title}</Text>
            <Text style={s.body}>{p.detail}</Text>
          </View>
        ))}
      </View>
    );
  if (x.tab === 'admissions')
    return (
      <View style={[s.card, s.pad]}>
        <Text style={s.eyebrow}>{sp.admissions.status}</Text>
        <Text style={s.body}>{sp.admissions.detail}</Text>
        {sp.admissions.steps.map((st, i) => (
          <View key={st} style={s.step}>
            <Text style={s.stepNum}>{i + 1}</Text>
            <Text style={s.body}>{st}</Text>
          </View>
        ))}
        <View style={s.start}>
          <Button label={`Apply to ${sp.name.split(' ')[0]}`} icon="arrowRight" onPress={x.apply} />
        </View>
      </View>
    );
  if (x.tab === 'jobs')
    return (
      <View style={[s.card, s.pad]}>
        {sp.jobs.map((j) => (
          <View key={j.title} style={s.row}>
            <Icon name="briefcase" size={20} color={Maple.navy} />
            <View style={s.flex}>
              <Text style={s.itemTitle}>{j.title}</Text>
              <Text style={s.meta}>{j.meta}</Text>
            </View>
            <Button label="Apply Now" icon="arrowRight" compact onPress={x.apply} />
          </View>
        ))}
      </View>
    );
  if (x.tab === 'events')
    return (
      <View style={[s.card, s.pad]}>
        {sp.events.map((e) => {
          const on = x.isRemembered(e.title);
          return (
            <View key={e.title} style={s.row}>
              <View style={s.date}>
                <Text style={s.meta}>{e.month}</Text>
                <Text style={s.day}>{e.day}</Text>
              </View>
              <View style={s.flex}>
                <Text style={s.itemTitle}>{e.title}</Text>
                <Text style={s.meta}>{e.detail}</Text>
              </View>
              <Button label={on ? 'Added' : 'Add to Calendar'} icon={on ? 'check' : 'calendar'} variant="secondary" compact onPress={() => x.remember(e.title)} />
            </View>
          );
        })}
      </View>
    );
  return (
    <View style={[s.card, s.pad, s.gallery]}>
      {sp.gallery.map((g, i) => (
        <Image key={i} decorative source={g} style={s.galleryTile} contentFit="cover" />
      ))}
    </View>
  );
}

function TabBody({ sp, x, phone }: { sp: SchoolProfile; x: P; phone: boolean }) {
  const posts = sp.posts.map((p) => <PostCard key={p.id} p={p} a={x.actions(p)} phone={phone} />);
  if (x.tab === 'overview')
    return (
      <>
        <About sp={sp} phone={phone} />
        {posts}
      </>
    );
  if (x.tab === 'posts') return <>{posts}</>;
  return <Lists sp={sp} x={x} />;
}

function Highlights({ sp }: { sp: SchoolProfile }) {
  return (
    <>
      <View style={[s.card, s.pad]}>
        <Text style={s.sectionTitle} accessibilityRole="header">
          School Highlights
        </Text>
        <View style={s.highlights}>
          {sp.highlights.map((h) => (
            <View key={h.label} style={s.highlight}>
              <Icon name={h.icon} size={24} color={Maple.navy} />
              <Text style={s.kpi}>{h.value}</Text>
              <Text style={s.meta}>{h.label}</Text>
            </View>
          ))}
        </View>
      </View>
      <View style={[s.card, s.pad]}>
        <Text style={s.sectionTitle} accessibilityRole="header">
          Latest Updates
        </Text>
        {sp.updates.map((u) => (
          <View key={u.title} style={s.row}>
            <Image decorative source={u.image} style={s.updateImage} contentFit="cover" />
            <View style={s.flex}>
              <Text style={s.itemTitle}>{u.title}</Text>
              <Text style={s.meta}>{u.ago}</Text>
            </View>
          </View>
        ))}
      </View>
    </>
  );
}

interface ProfileProps {
  sp: SchoolProfile;
  ops?: ProfileOps;
}

export function NetworkProfileDesk({ sp, viewer, ops }: ProfileProps & { viewer: FeedHome }) {
  const x = useProfile(sp, ops);
  const own = viewer.role === 'school';
  const ownKey = sp.nav.some((sec) => sec.items.some((i) => i.key === 'manage')) ? 'manage' : 'profile';
  return (
    <NetworkFrame person={viewer.person} account={viewer.account} sections={own ? sp.nav : viewer.nav} active={own ? ownKey : ''} search={viewer.search} roles={viewer.roles}>
      <View style={s.columns}>
        <View style={s.main}>
          <Header sp={sp} x={x} phone={false} />
          <TabBody sp={sp} x={x} phone={false} />
        </View>
        <View style={s.right}>
          <Highlights sp={sp} />
        </View>
      </View>
    </NetworkFrame>
  );
}

export function NetworkProfilePhone({ sp, ops }: ProfileProps) {
  const x = useProfile(sp, ops);
  return (
    <View style={s.phone}>
      <LearnerPhoneTop />
      <PageScroll contentContainerStyle={s.phonePage}>
        <Header sp={sp} x={x} phone />
        <TabBody sp={sp} x={x} phone />
        <Highlights sp={sp} />
      </PageScroll>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  columns: { flexDirection: 'row', gap: Space.lg, alignItems: 'flex-start' },
  main: { flex: 1, gap: Space.md, minWidth: 0 },
  right: { width: RIGHT_RAIL, gap: Space.md },
  card: { backgroundColor: Maple.surface, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, overflow: 'hidden' },
  pad: { padding: Space.md, gap: Space.sm },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md, paddingHorizontal: Space.lg, paddingTop: Space.sm },
  headRowP: { flexWrap: 'wrap', paddingHorizontal: Space.md },
  crest: { width: CREST, height: CREST, marginTop: -CREST / 2, borderRadius: Radii.pill, backgroundColor: Maple.surface, borderWidth: 4, borderColor: Maple.surface },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, flexWrap: 'wrap' },
  name: { ...TypeScale.pageTitle, color: Maple.navy },
  verified: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  verifiedText: { ...TypeScale.label, color: Maple.blueText, fontWeight: '600' },
  meta: { ...TypeScale.meta, color: Maple.secondary },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingBottom: Space.xxs },
  tabs: { paddingHorizontal: Space.md, gap: Space.xxs, marginTop: Space.md, borderTopWidth: 1, borderTopColor: Maple.border },
  tab: { minHeight: 46, justifyContent: 'center', paddingHorizontal: Space.sm, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: Maple.blue },
  tabText: { ...TypeScale.label, color: Maple.body },
  tabTextOn: { color: Maple.blueText, fontWeight: '700' },
  hover: { backgroundColor: Maple.blueSoft },
  aboutRow: { flexDirection: 'row', gap: Space.md },
  sectionTitle: { ...TypeScale.sectionTitle, color: Maple.navy },
  body: { ...TypeScale.body, color: Maple.body, flexShrink: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs, marginTop: Space.xs },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border },
  chipText: { ...TypeScale.meta, color: Maple.navy, fontWeight: '600' },
  aboutPhoto: { width: 280, height: 150, borderRadius: Radii.control },
  aboutPhotoP: { width: '100%', height: 150, borderRadius: Radii.control },
  item: { gap: Space.xxs, paddingVertical: Space.xs, borderBottomWidth: 1, borderBottomColor: Maple.border },
  itemTitle: { ...TypeScale.label, color: Maple.navy, fontWeight: '700' },
  eyebrow: { ...TypeScale.eyebrow, color: Maple.successText },
  step: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  stepNum: {
    ...TypeScale.label,
    width: 26,
    height: 26,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blueSoft,
    color: Maple.blueText,
    textAlign: 'center',
    lineHeight: 26,
    overflow: 'hidden',
    fontWeight: '700',
  },
  start: { alignSelf: 'flex-start', marginTop: Space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.xs },
  date: { width: 48, alignItems: 'center', paddingVertical: Space.xxs, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border },
  day: { ...TypeScale.sectionTitle, color: Maple.navy },
  gallery: { flexDirection: 'row', flexWrap: 'wrap' },
  galleryTile: { width: GALLERY_TILE, height: GALLERY_TILE * 0.7, borderRadius: Radii.control, flexGrow: 1 },
  highlights: { flexDirection: 'row', justifyContent: 'space-between' },
  highlight: { flex: 1, alignItems: 'center', gap: 2 },
  kpi: { ...TypeScale.sectionTitle, color: Maple.navy },
  updateImage: { width: 72, height: 56, borderRadius: Radii.control },
  phone: { flex: 1, backgroundColor: Maple.canvas },
  phonePage: { padding: Space.md, gap: Space.md },
});
