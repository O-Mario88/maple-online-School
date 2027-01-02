/**
 * Maple Shorts one at a time, as on YouTube Shorts (Edwin, 2 Jan 2027: "look and behaves exactly like Youtube Shorts"):
 * each fills the height of the page, plays by itself and loops; a swipe, a scroll, the arrow buttons or the arrow keys
 * bring the next. Its buttons stand beside it on a laptop and over it on a phone. No comments: these are for children.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { type ComponentRef, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button } from '@/components/ui';
import { Maple, Radii, TypeScale } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';
import { HIDDEN } from '@/lib/hidden';
import type { IconName } from '@/lib/icons';
import { useInFront } from '@/lib/media/in-front';
import { prefersReducedMotion } from '@/lib/motion';
import { formatCount, stepClip } from '@/lib/shorts';

import type { ShortItem } from './shorts';
import { ShortVideo } from './ShortVideo';

const SHAPE = 9 / 16;
/** The room beside the video on a laptop for its buttons and the arrows. */
const BESIDE = 200;
const STAGE_PAD = 12;
const VIEWABLE = { itemVisiblePercentThreshold: 60 };
/** The part of a FlatList "viewable item" the feed reads. */
type Visible = { index?: number | null; item: ShortItem };

const initial = (name: string) => name.replace(/^(Mr|Ms|Mrs|Dr)\.\s*/, '').slice(0, 1);

export interface ShortsActions {
  liked: (x: ShortItem) => boolean;
  likes: (x: ShortItem) => number;
  onLike: (x: ShortItem) => void;
  saved: (x: ShortItem) => boolean;
  onSave: (x: ShortItem) => void;
  onSubject: (x: ShortItem) => void;
  /** Whether the learner needs a plan to play it, and what shows the plans. */
  locked: (x: ShortItem) => boolean;
  onPlans: (x: ShortItem) => void;
}

function Act({ icon, label, says, on = false, over, onPress }: { icon: IconName; label: string; says: string; on?: boolean; over: boolean; onPress: () => void }) {
  const ink = on ? Maple.blue : over ? Maple.white : Maple.navy;
  return (
    <Pressable style={s.act} onPress={onPress} accessibilityRole="button" accessibilityLabel={says} accessibilityState={{ selected: on }}>
      <View style={[s.actRound, over && s.actOver, on && s.actOn]}>
        <Icon name={icon} size={22} color={ink} />
      </View>
      <Text style={[s.actText, over && s.actTextOver]}>{label}</Text>
    </Pressable>
  );
}

interface PageProps extends ShortsActions {
  x: ShortItem;
  active: boolean;
  width: number;
  height: number;
  /** Its buttons beside it, as on YouTube's website, rather than over it. */
  stage: boolean;
  muted: boolean;
  onMuted: (muted: boolean) => void;
}

/** What is in the frame when there is nothing to play: a locked Short, or one with no video yet. */
function Still({ x, locked, onPlans }: { x: ShortItem; locked: boolean; onPlans: () => void }) {
  return (
    <View style={[StyleSheet.absoluteFill, s.still]}>
      {locked ? (
        <>
          <Icon name="lock" size={30} color={Maple.white} />
          <Text style={s.stillText}>This Short is part of a Maple plan.</Text>
          <Button label="See plans" variant="secondary" compact onPress={onPlans} />
        </>
      ) : x.video_url ? null : (
        <Text style={s.stillText}>This Short has no video to play yet.</Text>
      )}
    </View>
  );
}

function ShortPage({ x, active, width, height, stage, muted, onMuted, ...a }: PageProps) {
  const [tries, setTries] = useState(0);
  const locked = a.locked(x);
  const tall = stage ? height - STAGE_PAD * 2 : height;
  const wide = stage ? Math.min(Math.round(tall * SHAPE), width - BESIDE) : width;
  const liked = a.liked(x);
  const saved = a.saved(x);
  const acts: ReactNode = (
    <View style={stage ? s.acts : s.actsOver}>
      <Act icon="thumbUp" label={formatCount(a.likes(x))} says={liked ? `Take back your like of ${x.title}` : `Like ${x.title}`} on={liked} over={!stage} onPress={() => a.onLike(x)} />
      <Act icon={saved ? 'bookmarkOn' : 'bookmark'} label={saved ? 'Saved' : 'Save'} says={saved ? 'Saved to your flashcards' : 'Save to flashcards'} on={saved} over={!stage} onPress={() => a.onSave(x)} />
      <Act icon="library" label="Subject" says={`Full subject: ${x.subject}`} over={!stage} onPress={() => a.onSubject(x)} />
      <Act icon={muted ? 'volumeOff' : 'volume'} label={muted ? 'Sound off' : 'Sound'} says={muted ? 'Turn the sound on' : 'Turn the sound off'} over={!stage} onPress={() => onMuted(!muted)} />
    </View>
  );
  return (
    // Only the Short on screen is there for a keyboard or a screen reader.
    <View style={[s.page, { width, height }]} {...(active ? {} : HIDDEN)}>
      <View testID={`short-${x.id}`} style={[s.frame, stage && s.frameStage, { width: wide, height: tall }]}>
        <LinearGradient colors={[Palette.teal950d, Palette.teal950c]} style={StyleSheet.absoluteFill} />
        <Text style={s.board} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.5}>
          {x.board || x.subject}
        </Text>
        {active && !locked && x.video_url ? (
          <ShortVideo key={tries} url={x.video_url} title={x.title} seconds={x.seconds} muted={muted} onMuted={() => onMuted(true)} onRetry={() => setTries(tries + 1)} />
        ) : (
          <Still x={x} locked={locked} onPlans={() => a.onPlans(x)} />
        )}
        <LinearGradient colors={['transparent', Overlay.blackA75]} style={[s.words, !stage && s.wordsBesideActs]} pointerEvents="none">
          <View style={s.teacher}>
            <View style={s.face}>
              <Text aria-hidden style={s.faceText}>
                {initial(x.teacher)}
              </Text>
            </View>
            <Text style={s.teacherName} numberOfLines={1}>
              {x.teacher}
            </Text>
          </View>
          <Text style={s.title}>{x.title}</Text>
          <Text style={s.subject}>{x.subject}</Text>
        </LinearGradient>
        {stage ? null : acts}
      </View>
      {stage ? acts : null}
    </View>
  );
}

interface ShortsFeedProps extends ShortsActions {
  items: readonly ShortItem[];
  /** The Short it opens on; the first when it isn't there. */
  start?: string;
  onShown: (id: string) => void;
  stage: boolean;
  /** Over the top of the feed on a phone. */
  top?: ReactNode;
}

function Arrow({ up = false, off, onPress }: { up?: boolean; off: boolean; onPress: () => void }) {
  return (
    <Pressable style={[s.arrow, off && s.arrowOff]} onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={up ? 'Previous Short' : 'Next Short'} accessibilityState={{ disabled: off }}>
      <Icon name={up ? 'chevronUp' : 'chevronDown'} size={24} color={Maple.navy} />
    </Pressable>
  );
}

const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

export function ShortsFeed({ items, start, onShown, stage, top, ...actions }: ShortsFeedProps) {
  const [room, setRoom] = useState({ width: 0, height: 0 });
  // Where it opens; the Short on screen after that is the list's own business.
  const [first] = useState(() => Math.max(0, items.findIndex((x) => x.id === start)));
  const [index, setIndex] = useState(first);
  const [muted, setMuted] = useState(false);
  const list = useRef<ComponentRef<typeof FlatList<ShortItem>>>(null);
  const inFront = useInFront();
  const { height } = room;

  // The web's list ignores initialScrollIndex, and turning a phone changes every page's height.
  const keepPlace = useRef(first);
  useEffect(() => {
    if (!height) return undefined;
    const soon = setTimeout(() => list.current?.scrollToOffset({ offset: keepPlace.current * height, animated: false }), 0);
    return () => clearTimeout(soon);
  }, [height]);

  const go = useCallback((by: number) => list.current?.scrollToOffset({ offset: stepClip(index, by, items.length) * height, animated: !prefersReducedMotion() }), [index, items.length, height]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !inFront) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      e.preventDefault();
      go(e.key === 'ArrowDown' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, inFront]);

  // FlatList keeps one handler for its whole life; it reads the latest onShown from a ref.
  const told = useRef(onShown);
  useEffect(() => {
    told.current = onShown;
  }, [onShown]);
  const [onViewable] = useState(() => ({ viewableItems }: { viewableItems: Visible[] }) => {
    const seen = viewableItems[0];
    if (seen?.index == null) return;
    keepPlace.current = seen.index;
    setIndex(seen.index);
    told.current(seen.item.id);
  });

  return (
    <View testID="shorts-feed" style={s.feed} onLayout={(e) => setRoom({ width: Math.round(e.nativeEvent.layout.width), height: Math.round(e.nativeEvent.layout.height) })}>
      {height ? (
        <FlatList
          keyboardShouldPersistTaps="handled"
          ref={list}
          testID="shorts-list"
          style={s.list}
          data={items}
          keyExtractor={(x) => x.id}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          initialScrollIndex={first}
          getItemLayout={(_, i) => ({ length: height, offset: height * i, index: i })}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={VIEWABLE}
          extraData={[index, muted, actions]}
          renderItem={({ item, index: i }) => <ShortPage {...actions} x={item} active={i === index} width={room.width} height={height} stage={stage} muted={muted} onMuted={setMuted} />}
        />
      ) : null}
      {top}
      {stage ? (
        <View style={s.arrows} pointerEvents="box-none">
          <Arrow up off={index === 0} onPress={() => go(-1)} />
          <Arrow off={index >= items.length - 1} onPress={() => go(1)} />
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  feed: { flex: 1, minWidth: 0, minHeight: 0, overflow: 'hidden' },
  list: { flex: 1 },
  page: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 },
  frame: { overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: Palette.teal950c },
  frameStage: { borderRadius: Radii.card },
  board: { position: 'absolute', top: '22%', left: 20, right: 20, fontSize: 26, lineHeight: 34, fontStyle: 'italic', textAlign: 'center', color: Overlay.whiteA92 },
  still: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 28 },
  stillText: { ...TypeScale.body, color: Maple.white, textAlign: 'center' },
  words: { gap: 6, paddingHorizontal: 16, paddingTop: 60, paddingBottom: 18 },
  wordsBesideActs: { paddingRight: 84 },
  teacher: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  face: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: Maple.warningText },
  faceText: { fontSize: 14, fontWeight: '700', color: Maple.white },
  teacherName: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: Maple.white },
  title: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: Maple.white },
  subject: { fontSize: 13, color: Overlay.whiteA85 },
  acts: { alignSelf: 'flex-end', gap: 14, alignItems: 'center', paddingBottom: 24 },
  actsOver: { position: 'absolute', right: 8, bottom: 22, gap: 14, alignItems: 'center' },
  act: { minWidth: 60, alignItems: 'center', gap: 5 },
  actRound: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: Maple.blueSoft },
  actOver: { backgroundColor: Overlay.blackA55 },
  actOn: { backgroundColor: Maple.blueSelected },
  actText: { fontSize: 12, fontWeight: '600', color: Maple.navy },
  actTextOver: { color: Maple.white, textShadowColor: Overlay.blackA50, textShadowRadius: 4 },
  arrows: { position: 'absolute', right: 0, top: 0, bottom: 0, justifyContent: 'center', gap: 14 },
  arrow: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 26, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  arrowOff: { opacity: 0.4 },
});
