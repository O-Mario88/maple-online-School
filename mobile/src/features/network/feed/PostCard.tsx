/**
 * One post in a School Network feed (references 1–4): the author with their verified tick, badge and
 * Follow, an optional chip and title, the text, its media (a photo grid, a concept map with notes, a
 * resource beside a photo, or a learner question to answer) and Like, Comment, Share and Save.
 */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image, type Picture } from '@/components/picture';
import { Button, IconButton, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { type FeedPost, gridOf, type PostMedia, type Resource, type Tone } from '@/lib/network/feed';
import { formatCount } from '@/lib/shorts';

export interface PostActions {
  liked: boolean;
  saved: boolean;
  following: boolean;
  onLike: () => void;
  onSave: () => void;
  onFollow: () => void;
  onComment: () => void;
  onShare: () => void;
  /** Opens the report sheet; without it the post has no "more" button. */
  onReport?: () => void;
  onAnswer: () => void;
  onOpen: (r: Resource) => void;
  /** A post's own button: "View & Give Feedback", "Apply Now". */
  onAction: (label: string) => void;
}

const AVATAR = 48;
const MEDIA_H = 300;
const MEDIA_H_PHONE = 180;
const FACE = 22;
/** The narrowest a file card, concept map or picture beside it may be before they stack. */
const PART_MIN = 220;
/** The narrowest the author's name and school line may be before the buttons wrap under them. */
const NAME_MIN = 140;

export const TONES: Record<Tone, { bg: string; fg: string }> = {
  blue: { bg: Maple.blueSoft, fg: Maple.blueText },
  amber: { bg: Maple.warningSoft, fg: Maple.warningText },
  green: { bg: Maple.successSoft, fg: Maple.successText },
  teal: { bg: Palette.teal100b, fg: Palette.teal900 },
  rose: { bg: Maple.errorSoft, fg: Maple.errorText },
};

function Author({ p, a }: { p: FeedPost; a: PostActions }) {
  const { author } = p;
  return (
    <View style={s.author}>
      <Image decorative source={author.avatar} style={author.school ? s.crest : s.avatar} contentFit={author.school ? 'contain' : 'cover'} />
      <View style={s.authorText}>
        <View style={s.nameRow}>
          <Text style={s.name}>{author.name}</Text>
          {author.verified ? <Icon name="verified" size={16} color={Maple.blue} /> : null}
          {author.badge ? <Text style={s.badge}>{author.badge}</Text> : null}
        </View>
        <Text style={s.meta}>{`${author.context} · ${p.ago}`}</Text>
      </View>
      {p.follow ? (
        <Button label={a.following ? 'Following' : 'Follow'} icon={a.following ? 'check' : 'plus'} variant="secondary" compact onPress={a.onFollow} />
      ) : null}
      {a.onReport ? <IconButton icon="more" label={`More for this post by ${author.name}`} onPress={a.onReport} /> : null}
    </View>
  );
}

function ResourceBox({ r, a }: { r: Resource; a: PostActions }) {
  return (
    <Tap onPress={() => a.onOpen(r)} label={`Download ${r.name} ${r.size} · ${r.kind}`} style={s.resource} hoverStyle={s.hover}>
      <Icon name="doc" size={28} color={Maple.blue} />
      <View style={s.flex}>
        <Text style={s.resourceName}>{r.name}</Text>
        <Text style={s.meta}>{`${r.size} · ${r.kind}`}</Text>
      </View>
      <View style={s.download}>
        <Icon name="download" size={18} color={Maple.blueText} />
      </View>
    </Tap>
  );
}

function Grid({ images, phone }: { images: readonly Picture[]; phone: boolean }) {
  const g = gridOf(images);
  return (
    <View style={[s.grid, { height: phone ? MEDIA_H_PHONE : MEDIA_H }]}>
      <Image decorative source={g.lead} style={s.gridLead} contentFit="cover" />
      {g.side.length ? (
        <View style={s.gridSide}>
          {g.side.map((img, i) => (
            <View key={i} style={s.gridCell}>
              <Image decorative source={img} style={StyleSheet.absoluteFill} contentFit="cover" />
              {i === g.side.length - 1 && g.more > 0 ? (
                <View style={s.more}>
                  <Text style={s.moreText}>{`+${g.more}`}</Text>
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** A concept map drawn as text bubbles round a centre idea (sharp at any size, read out in order). */
function Concept({ m }: { m: Extract<PostMedia, { kind: 'concept' }> }) {
  const half = Math.ceil(m.nodes.length / 2);
  const row = (nodes: typeof m.nodes) => (
    <View style={s.conceptRow}>
      {nodes.map((n) => (
        <Text key={n.label} style={[s.node, { backgroundColor: TONES[n.tone].bg, color: TONES[n.tone].fg }]}>
          {n.label}
        </Text>
      ))}
    </View>
  );
  return (
    <View style={s.concept} accessible accessibilityLabel={`Concept map: ${m.centre}, linked to ${m.nodes.map((n) => n.label).join(', ')}`}>
      {row(m.nodes.slice(0, half))}
      <Text style={s.centre}>{m.centre}</Text>
      {row(m.nodes.slice(half))}
    </View>
  );
}

function Media({ p, a, phone }: { p: FeedPost; a: PostActions; phone: boolean }) {
  const m = p.media;
  if (!m) return null;
  if (m.kind === 'grid') return <Grid images={m.images} phone={phone} />;
  if (m.kind === 'image') return <Image decorative source={m.image} style={[s.single, { height: phone ? MEDIA_H_PHONE : MEDIA_H }]} contentFit="cover" />;
  if (m.kind === 'concept')
    return (
      <View style={[s.pair, phone && s.pairP]}>
        <Concept m={m} />
        <ResourceBox r={m.resource} a={a} />
      </View>
    );
  if (m.kind === 'resource')
    return (
      <View style={[s.pair, phone && s.pairP]}>
        <ResourceBox r={m.resource} a={a} />
        {m.image ? <Image decorative source={m.image} style={s.pairImage} contentFit="cover" /> : null}
      </View>
    );
  if (m.kind === 'responses')
    return (
      <View style={[s.pair, phone && s.pairP]}>
        <View style={s.responses}>
          <View style={s.responsesHead}>
            <Icon name="doc" size={20} color={Maple.blue} />
            <Text style={s.resourceName}>{`Learner Responses (${m.count})`}</Text>
          </View>
          <Button label={m.action} icon="arrowRight" compact onPress={() => a.onAction(m.action)} />
        </View>
        {m.image ? <Image decorative source={m.image} style={s.pairImage} contentFit="cover" /> : null}
      </View>
    );
  if (m.kind === 'vacancy')
    return (
      <View style={s.vacancy}>
        <View style={s.responsesHead}>
          <Icon name="briefcase" size={18} color={Maple.warningText} />
          <Text style={s.vacancyTag}>Teaching Opportunity</Text>
        </View>
        <Text style={s.title}>{m.title}</Text>
        <Text style={s.meta}>{m.meta}</Text>
        <View style={s.vacancyAction}>
          <Button label={m.action} icon="arrowRight" onPress={() => a.onAction(m.action)} />
        </View>
      </View>
    );
  return (
    <View style={s.question}>
      <View style={s.faces}>
        {m.faces.map((f, i) => (
          <Image key={i} decorative source={f} style={[s.face, i > 0 && s.faceOverlap]} contentFit="cover" />
        ))}
      </View>
      <Text style={s.meta}>{`${m.answers} answers · Last answer by ${m.last}`}</Text>
    </View>
  );
}

function Reactions({ p, a }: { p: FeedPost; a: PostActions }) {
  const actions = [
    { label: a.liked ? 'Liked' : 'Like', icon: 'thumbUp' as const, on: a.liked, press: a.onLike },
    { label: 'Comment', icon: 'chat' as const, on: false, press: a.onComment },
    { label: 'Share', icon: 'share' as const, on: false, press: a.onShare },
    { label: a.saved ? 'Saved' : 'Save', icon: 'bookmark' as const, on: a.saved, press: a.onSave },
  ];
  return (
    <>
      <View style={s.counts}>
        <View style={s.likes}>
          <View style={[s.bubble, s.bubbleBlue]}>
            <Icon name="thumbUp" size={10} color={Maple.white} />
          </View>
          <View style={[s.bubble, s.bubbleRed]}>
            <Icon name="heartFill" size={10} color={Maple.white} />
          </View>
          <Text style={s.meta}>{formatCount(p.reactions + (a.liked ? 1 : 0))}</Text>
        </View>
        <Text style={s.meta}>{`${p.comments} comments${p.shares ? ` · ${p.shares} shares` : ''}`}</Text>
      </View>
      <View style={s.actions}>
        {actions.map((x) => (
          <Tap key={x.label} onPress={x.press} label={x.label} selected={x.on} style={s.action} hoverStyle={s.hover}>
            <Icon name={x.icon} size={20} color={x.on ? Maple.blueText : Maple.body} />
            <Text style={[s.actionText, x.on && s.actionOn]}>{x.label}</Text>
          </Tap>
        ))}
      </View>
    </>
  );
}

export function PostCard({ p, a, phone = false }: { p: FeedPost; a: PostActions; phone?: boolean }) {
  const question = p.media?.kind === 'question';
  return (
    <View style={s.card}>
      <Author p={p} a={a} />
      {p.chip || p.title ? (
        <View style={s.chipRow}>
          {p.chip ? (
            <View style={[s.chip, { backgroundColor: TONES[p.chip.tone].bg }]}>
              <Icon name={p.chip.icon} size={14} color={TONES[p.chip.tone].fg} />
              <Text style={[s.chipText, { color: TONES[p.chip.tone].fg }]}>{p.chip.label}</Text>
            </View>
          ) : null}
          {p.title ? <Text style={s.title}>{p.title}</Text> : null}
        </View>
      ) : null}
      <View style={question ? s.questionRow : undefined}>
        {p.body ? <Text style={[s.body, question && s.flex]}>{p.body}</Text> : null}
        {question ? <Button label="Answer" icon="chat" variant="secondary" compact onPress={a.onAnswer} /> : null}
      </View>
      <Media p={p} a={a} phone={phone} />
      {question ? null : <Reactions p={p} a={a} />}
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  card: { backgroundColor: Maple.surface, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, padding: Space.md, gap: Space.sm },
  // On a narrow card the Follow and More buttons wrap under the name instead of squeezing it to a sliver (audit D-39).
  author: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, flexWrap: 'wrap' },
  authorText: { flex: 1, minWidth: NAME_MIN },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: Radii.pill },
  crest: { width: AVATAR, height: AVATAR, borderRadius: Radii.pill, backgroundColor: Maple.blueSoft },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, flexWrap: 'wrap' },
  name: { ...TypeScale.cardTitle, color: Maple.navy, fontWeight: '700' },
  badge: { ...TypeScale.meta, color: Maple.warningText, backgroundColor: Maple.warningSoft, paddingHorizontal: Space.xs, borderRadius: Radii.pill, overflow: 'hidden' },
  meta: { ...TypeScale.meta, color: Maple.secondary },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, flexWrap: 'wrap' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: Space.xs, paddingVertical: 3, borderRadius: Radii.pill },
  chipText: { ...TypeScale.meta, fontWeight: '600' },
  title: { ...TypeScale.cardTitle, color: Maple.navy, fontWeight: '700' },
  body: { ...TypeScale.body, color: Maple.body },
  questionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  grid: { flexDirection: 'row', gap: Space.xs, borderRadius: Radii.control, overflow: 'hidden' },
  gridLead: { flex: 2, height: '100%' },
  gridSide: { flex: 1, gap: Space.xs },
  gridCell: { flex: 1, overflow: 'hidden' },
  more: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: Maple.overlay, alignItems: 'center', justifyContent: 'center' },
  moreText: { ...TypeScale.sectionTitle, color: Maple.white },
  single: { width: '100%', borderRadius: Radii.control },
  // Side by side while each part keeps a readable width, one under the other when the card is narrower (audit D-39).
  pair: { flexDirection: 'row', gap: Space.sm, flexWrap: 'wrap' },
  pairP: { flexDirection: 'column' },
  pairImage: { flex: 1, minWidth: PART_MIN, minHeight: 160, borderRadius: Radii.control },
  resource: {
    flex: 1,
    minWidth: PART_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.md,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.subtle,
    minHeight: 80,
  },
  resourceName: { ...TypeScale.label, color: Maple.navy, fontWeight: '600' },
  download: { width: 36, height: 36, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.blueLine, alignItems: 'center', justifyContent: 'center' },
  concept: { flex: 1.4, minWidth: PART_MIN, gap: Space.sm, padding: Space.md, borderRadius: Radii.control, backgroundColor: Maple.goldTint, alignItems: 'center', justifyContent: 'center', minHeight: 160 },
  conceptRow: { flexDirection: 'row', gap: Space.sm, flexWrap: 'wrap', justifyContent: 'center' },
  node: { ...TypeScale.label, paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.pill, overflow: 'hidden' },
  centre: {
    ...TypeScale.sectionTitle,
    color: Maple.navy,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.xs,
    borderRadius: Radii.pill,
    borderWidth: 2,
    borderColor: Maple.navy,
    backgroundColor: Maple.blueSoft,
    overflow: 'hidden',
  },
  question: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  responses: { flex: 1, minWidth: PART_MIN, gap: Space.sm, padding: Space.md, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.subtle, justifyContent: 'center' },
  responsesHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  vacancy: { gap: Space.xxs, padding: Space.md, borderRadius: Radii.control, backgroundColor: Maple.goldTint, borderWidth: 1, borderColor: Maple.goldSoft },
  vacancyTag: { ...TypeScale.meta, color: Maple.warningText, fontWeight: '700' },
  vacancyAction: { alignSelf: 'flex-start', marginTop: Space.xs },
  faces: { flexDirection: 'row' },
  face: { width: FACE, height: FACE, borderRadius: Radii.pill, borderWidth: 1.5, borderColor: Maple.surface },
  faceOverlap: { marginLeft: -6 },
  counts: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  likes: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  bubble: { width: 18, height: 18, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: Maple.surface },
  bubbleBlue: { backgroundColor: Maple.blue },
  bubbleRed: { backgroundColor: Maple.error, marginLeft: -6, marginRight: Space.xxs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', borderTopWidth: 1, borderTopColor: Maple.border, paddingTop: Space.xs },
  action: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 36, paddingHorizontal: Space.xs, borderRadius: Radii.control },
  actionText: { ...TypeScale.label, color: Maple.body },
  actionOn: { color: Maple.blueText, fontWeight: '700' },
  hover: { backgroundColor: Maple.blueSoft },
});
