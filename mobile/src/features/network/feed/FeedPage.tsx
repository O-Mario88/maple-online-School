/**
 * A School Network home feed for any role (references 1–4), drawn from one FeedHome: the navy frame,
 * the hero and cards, the composer, the tabs and posts, and the right column. In the sample build the
 * buttons work on the page; a learner's own post waits for a moderator before anyone else sees it.
 */
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PageScroll } from '@/components/shell/PageScroll';
import { Button, Tap } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { type FeedHome, type FeedPost, postsFor, type TabKey } from '@/lib/network/feed';
import { seeAllHref } from '@/lib/network/frames';
import { reviewHref } from '@/lib/network/review';
import { toast } from '@/lib/toast';

import { NetworkFrame } from '../NetworkFrame';
import { REPORT_REASONS } from '../useLearnerNetwork';
import { Composer, FeedCards, FeedHero, FeedStrip, FeedTabs } from './FeedTop';
import { PostCard } from './PostCard';
import { type RailActions, RailCards } from './RailCards';

const RIGHT_RAIL = 360;
const MIN_TEXT = 3;
const PROFILE = '/network/schools/riverside';
/** A vacancy's Apply Now: Maple has no job applications, so the teacher writes to the school. */
const VACANCY_CONTACT = '/messages';
/** A teacher's own question's button: it opens their review of the answers. */
const REVIEW = 'View & Give Feedback';

/** Where the page's links and tiles go. */
const GO: Readonly<Record<string, string>> = {
  'Apply Now': '/learn/apply',
  'View Profile': PROFILE,
  'View School Profile': PROFILE,
  'Virtual Tour': PROFILE,
  'Admissions Info': PROFILE,
  'Apply for a Teaching Position': PROFILE,
  'Explore Stories': '/network',
  'Create a Post': '/network',
  'Explore Schools': '/learn/schools',
  'Follow Schools & Institutions': '/learn/schools',
  'Join Discussions': '/learn/squads',
  'Study Groups': '/learn/squads',
  'Ask a Teacher': '/network/learning',
  'Events & Webinars': '/learn/live',
  Opportunities: '/learn/schools',
  // The teacher space (ideas go out from the teacher feed's composer).
  'Ask My Learners': '/teach/assignments/new',
  'Create Project': '/teach/assignments/new',
  'Share a Resource': '/teach/library',
  'Post a Teaching Idea': '/network',
  Collaborate: '/network',
  'View All': '/teach/learners',
  // The school space (the school feed's composer posts for the school).
  'Create Post': '/network',
  'Publish Event': '/network',
  'Add Job (Vacancy)': '/network',
  'Update Admissions': '/admin/admissions',
  'Invite Partner': '/messages',
};

/**
 * What the feed's buttons do in real builds: each goes to the API and resolves false when it couldn't
 * (the page then puts the change back). The sample build passes none and keeps everything on the page.
 */
export interface FeedOps {
  post: (body: string) => Promise<boolean>;
  react: (p: FeedPost, kind: 'like' | 'save', on: boolean) => Promise<boolean>;
  follow: (p: FeedPost, on: boolean) => Promise<boolean>;
  followSchool: (school: number, on: boolean) => Promise<boolean>;
  comment: (p: FeedPost, body: string) => Promise<boolean>;
  answer: (p: FeedPost, body: string) => Promise<boolean>;
  report: (p: FeedPost, reason: string) => Promise<boolean>;
  share: (p: FeedPost) => Promise<boolean>;
}

type OpenSheet = { kind: 'post' } | { kind: 'comment' | 'answer' | 'report'; post: FeedPost } | null;
type Ids = readonly string[];
const flip = (ids: Ids, id: string): Ids => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

const idsWhere = (posts: readonly FeedPost[], on: (p: FeedPost) => boolean | undefined, id: (p: FeedPost) => string = (p) => p.id): Ids =>
  posts.filter((p) => on(p)).map(id);

function useFeed(home: FeedHome, ops?: FeedOps) {
  const [tab, setTab] = useState<TabKey>(home.tabs[0].key);
  const [liked, setLiked] = useState<Ids>(() => idsWhere(home.posts, (p) => p.liked));
  const [saved, setSaved] = useState<Ids>(() => idsWhere(home.posts, (p) => p.saved));
  const [following, setFollowing] = useState<Ids>(() => idsWhere(home.posts, (p) => p.following, (p) => p.author.name));
  const [sending, setSending] = useState(false);
  const [connected, setConnected] = useState<Ids>([]);
  const [remembered, setRemembered] = useState<Ids>([]);
  const [hidden, setHidden] = useState<Ids>([]);
  const [mine, setMine] = useState<readonly FeedPost[]>([]);
  const [extra, setExtra] = useState<Readonly<Record<string, number>>>({});
  const [shared, setShared] = useState<Ids>([]);
  const [sheet, setSheet] = useState<OpenSheet>(null);
  const [draft, setDraft] = useState('');
  const open = (next: OpenSheet) => {
    setDraft('');
    setSheet(next);
  };
  /** A label from the page, or a real card's own link. */
  const go = (label: string) => router.push((label.startsWith('/') ? label : (GO[label] ?? '/network')) as Href);
  /** Flips an id on the page at once; real builds save it and flip it back if that fails. */
  const toggle = (set: (f: (ids: Ids) => Ids) => void, id: string, save?: () => Promise<boolean>) => {
    set((ids) => flip(ids, id));
    void save?.().then((ok) => (ok ? undefined : set((ids) => flip(ids, id))));
  };
  const sendToApi = async (o: FeedOps, s: NonNullable<OpenSheet>, text: string) => {
    if (s.kind === 'post') return o.post(text);
    if (s.kind === 'comment') return o.comment(s.post, text);
    if (s.kind === 'answer') return o.answer(s.post, text);
    return false;
  };
  const send = async () => {
    const text = draft.trim();
    if (!sheet || text.length < MIN_TEXT) return;
    if (ops) {
      setSending(true);
      try {
        if (await sendToApi(ops, sheet, text)) setSheet(null);
      } finally {
        setSending(false);
      }
      return;
    }
    if (sheet.kind === 'post') {
      const pending = home.role === 'learner';
      const post: FeedPost = {
        id: `mine-${mine.length + 1}`,
        author: { name: home.person.name, context: home.person.role, avatar: home.composer?.avatar ?? home.person.avatar },
        ago: 'Just now',
        chip: pending ? { label: 'Waiting for a moderator', icon: 'shield', tone: 'amber' } : undefined,
        body: text,
        reactions: 0,
        comments: 0,
        shares: 0,
        topics: [],
      };
      setMine((m) => [post, ...m]);
    } else if (sheet.kind !== 'report') {
      setExtra((e) => ({ ...e, [sheet.post.id]: (e[sheet.post.id] ?? 0) + 1 }));
    }
    setSheet(null);
  };
  const rail: RailActions = {
    isFollowing: (n) => following.includes(n),
    follow: (n, school) => toggle(setFollowing, n, ops && school != null ? () => ops.followSchool(school, !following.includes(n)) : undefined),
    isConnected: (n) => connected.includes(n),
    // Real builds invite from Study Groups, where the invite is sent; the sample marks it on the page.
    connect: (n) => (ops ? router.push('/learn/squads' as Href) : setConnected((c) => flip(c, n))),
    isRemembered: (t) => remembered.includes(t),
    remember: (t) => setRemembered((r) => flip(r, t)),
    seeAll: () => router.push(seeAllHref(home.role) as Href),
    open: go,
  };
  const posts = [...mine, ...postsFor(home.posts, tab)].filter((p) => !hidden.includes(p.id));
  const actions = (p: FeedPost) => ({
    liked: liked.includes(p.id),
    saved: saved.includes(p.id),
    following: following.includes(p.author.name),
    onLike: () => toggle(setLiked, p.id, ops ? () => ops.react(p, 'like', !liked.includes(p.id)) : undefined),
    onSave: () => toggle(setSaved, p.id, ops ? () => ops.react(p, 'save', !saved.includes(p.id)) : undefined),
    onFollow: () => toggle(setFollowing, p.author.name, ops ? () => ops.follow(p, !following.includes(p.author.name)) : undefined),
    onComment: () => open({ kind: 'comment', post: p }),
    onShare: () =>
      // Real builds count the share on the server and reload the feed; the sample counts it on the page.
      void Share.share({ message: `${p.author.name} on Maple School Network: ${p.body}` }).then((r) => {
        if (r.action === Share.dismissedAction) return;
        if (ops) void ops.share(p);
        else if (!shared.includes(p.id)) setShared((s) => [...s, p.id]);
      }),
    onReport: () => setSheet({ kind: 'report', post: p }),
    onAnswer: () => open({ kind: 'answer', post: p }),
    onOpen: () => router.push('/learn/library' as Href),
    onAction: (label: string) => (label === REVIEW ? router.push(reviewHref(p.id) as Href) : p.media?.kind === 'vacancy' ? router.push(VACANCY_CONTACT as Href) : go(label)),
  });
  const withShare = (p: FeedPost): FeedPost => (shared.includes(p.id) ? { ...p, shares: p.shares + 1 } : p);
  const withExtra = (p: FeedPost): FeedPost =>
    extra[p.id] ? (p.media?.kind === 'question' ? { ...p, media: { ...p.media, answers: p.media.answers + extra[p.id] } } : { ...p, comments: p.comments + extra[p.id] }) : p;
  const report = async (post: FeedPost, reason: string) => {
    if (ops && !(await ops.report(post, reason))) return;
    setHidden((h) => [...h, post.id]);
    setSheet(null);
    toast('Thank you. A moderator will look at this post.');
  };
  return { tab, setTab, posts: posts.map((p) => withShare(withExtra(p))), actions, rail, go, sheet, setSheet, open, draft, setDraft, send, report, sending };
}

type Feed = ReturnType<typeof useFeed>;

function Sheets({ f }: { f: Feed }) {
  const sh = f.sheet;
  const title = !sh ? '' : sh.kind === 'post' ? 'Create a post' : sh.kind === 'comment' ? 'Add a comment' : sh.kind === 'answer' ? 'Your answer' : 'Report this post';
  return (
    <Sheet visible={sh != null} title={title} onClose={() => f.setSheet(null)}>
      {sh?.kind === 'report' ? (
        <>
          <Text style={s.prompt}>A Maple moderator will look at it. You won’t see it again.</Text>
          {REPORT_REASONS.map((r) => (
            <Tap key={r} onPress={() => void f.report(sh.post, r)} style={s.reason} hoverStyle={s.hover}>
              <Icon name="flag" size={16} color={Maple.errorText} />
              <Text style={s.reasonText}>{r}</Text>
            </Tap>
          ))}
        </>
      ) : (
        <>
          {sh && sh.kind !== 'post' ? <Text style={s.prompt}>{sh.post.body}</Text> : null}
          <TextInput value={f.draft} onChangeText={f.setDraft} multiline placeholder="Write here…" placeholderTextColor={Maple.muted} accessibilityLabel={title} style={s.input} textAlignVertical="top" />
          <View style={s.buttons}>
            <Button label="Cancel" variant="secondary" onPress={() => f.setSheet(null)} />
            <Button label={sh?.kind === 'post' ? 'Post' : 'Send'} onPress={() => void f.send()} disabled={f.draft.trim().length < MIN_TEXT} busy={f.sending} />
          </View>
        </>
      )}
    </Sheet>
  );
}

function Body({ home, f, phone }: { home: FeedHome; f: Feed; phone: boolean }) {
  return (
    <>
      <FeedHero hero={home.hero} phone={phone} onTile={f.go} />
      {home.cards ? <FeedCards cards={home.cards} phone={phone} onCard={f.go} /> : null}
      {home.strip ? <FeedStrip strip={home.strip} onOpen={() => f.go(home.strip?.link ?? '')} /> : null}
      {home.composer ? <Composer c={home.composer} phone={phone} onOpen={() => f.open({ kind: 'post' })} /> : null}
      <FeedTabs home={home} tab={f.tab} onTab={f.setTab} onFilter={() => f.setTab(home.tabs[0].key)} />
      {f.posts.map((p) => (
        <PostCard key={p.id} p={p} a={f.actions(p)} phone={phone} />
      ))}
    </>
  );
}

export function FeedDesk({ home, ops }: { home: FeedHome; ops?: FeedOps }) {
  const f = useFeed(home, ops);
  return (
    <NetworkFrame
      person={home.person}
      account={home.account}
      sections={home.nav}
      active={home.nav[0].items[0].key}
      search={home.search}
      roles={home.roles}
      promo={home.railPromo}
      create={home.create}
      onCreate={() => f.open({ kind: 'post' })}
      onPromo={() => f.go(home.railPromo?.action ?? '')}>
      <View style={s.columns}>
        <View style={s.main}>
          <Body home={home} f={f} phone={false} />
        </View>
        <View style={s.right}>
          <RailCards cards={home.right} a={f.rail} />
        </View>
      </View>
      <Sheets f={f} />
    </NetworkFrame>
  );
}

export function FeedPhone({ home, avatar, ops }: { home: FeedHome; avatar?: number; ops?: FeedOps }) {
  const f = useFeed(home, ops);
  return (
    <View style={s.phone}>
      <PageScroll contentContainerStyle={s.phonePage}>
        <Body home={home} f={f} phone />
        <RailCards cards={home.right} a={f.rail} />
      </PageScroll>
      <Sheets f={f} />
    </View>
  );
}

const s = StyleSheet.create({
  columns: { flexDirection: 'row', gap: Space.lg, alignItems: 'flex-start' },
  main: { flex: 1, gap: Space.md, minWidth: 0 },
  right: { width: RIGHT_RAIL, gap: Space.md },
  phone: { flex: 1, backgroundColor: Maple.canvas },
  phonePage: { padding: Space.md, gap: Space.md },
  prompt: { ...TypeScale.body, color: Maple.body, marginBottom: Space.sm },
  input: { ...TypeScale.body, color: Maple.navy, minHeight: 120, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, padding: Space.sm },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: Space.sm, marginTop: Space.md },
  reason: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 44, paddingHorizontal: Space.sm, borderRadius: Radii.control },
  reasonText: { ...TypeScale.label, color: Maple.navy },
  hover: { backgroundColor: Maple.blueSoft },
});
