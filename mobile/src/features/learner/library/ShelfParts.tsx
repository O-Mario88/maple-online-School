import { Image } from '@/components/picture';
import { router } from 'expo-router';
import { type ComponentRef, type ReactNode, useRef, useState } from 'react';
import { type ImageStyle, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { Bar } from '@/features/learner/dashboard/DashParts';
import { subjectHrefFor } from '@/features/learner/subjects/subject-nav';
import { ContentStats } from '@/features/shared/ContentStats';
import { useMe } from '@/lib/auth/auth-context';
import type { IconName } from '@/lib/icons';
import type { Art } from '@/lib/library/hub';

import type { Book, Hub, ShelfState } from './useShelf';
import { Maple, TypeScale } from '@/constants/maple';
import { prefersReducedMotion } from '@/lib/motion';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { Palette } from '@/constants/palette';

const INK = Maple.navy;
const NAVY = Maple.blueHover;
const BODY = Maple.body;
const BLUE = Maple.blue;
const TAG: Record<string, { bg: string; fg: string }> = {
  Mathematics: { bg: Maple.blueSelected, fg: Maple.blueHover },
  English: { bg: Maple.successSoft, fg: Maple.successText },
  Biology: { bg: Maple.successSoft, fg: Maple.successText },
  Chemistry: { bg: Maple.warningSoft, fg: Maple.warningText },
  Physics: { bg: Maple.blueSelected, fg: Maple.blue },
  'Integrated Science': { bg: Maple.blueSelected, fg: Maple.blue },
  Science: { bg: Maple.blueSelected, fg: Maple.blue },
  Geography: { bg: Maple.warningSoft, fg: Maple.warningText },
  History: { bg: Maple.warningSoft, fg: Maple.warningText },
  'Social Studies': { bg: Maple.warningSoft, fg: Maple.warningText },
  ICT: { bg: Maple.blueSelected, fg: Maple.blueHover },
  'R.E.': { bg: Maple.warningSoft, fg: Maple.warningText },
  'Life Skills': { bg: Maple.successSoft, fg: Maple.successText },
  'Mixed Subjects': { bg: Maple.blueSelected, fg: Maple.blueHover },
};

/** Every sample book, video and resource opens in the book reader. */
export const openBook = (id: string) => router.push({ pathname: '/learn/library/[id]', params: { id } });

/**
 * Every book opens its own page: a book Maple holds is read there in the reader, a link or video shows
 * where it opens, and an item with neither says so. A file is never handed to the browser from here.
 */
const openShelfBook = (b: Book) => openBook(b.id);

/** The share of a tile its vector icon fills. */
const ART_ICON_RATIO = 0.46;

/**
 * A cover, thumbnail or subject picture: the image, a vector icon in a soft tile, or (with none)
 * a plain Maple Blue tile with a book, as the API has no cover art yet.
 */
function ArtBox({ art, style }: { art: Art; style: ViewStyle }) {
  // A bundled image is a number on iOS and Android and an object on the web; an icon is its name.
  if (art !== null && typeof art !== 'string') return <Image decorative source={art} style={style as ImageStyle} contentFit="cover" />;
  const side = Math.min(Number(style.width) || 24, Number(style.height) || 24);
  const size = Math.max(12, Math.round(side * ART_ICON_RATIO));
  if (typeof art === 'string')
    return (
      <View style={[style, styles.artTile]}>
        <Icon name={art} size={size} color={BLUE} />
      </View>
    );
  return (
    <View style={[style, styles.artBlank]}>
      <Icon name="book" size={size} color={Maple.surface} />
    </View>
  );
}
const typeLabel = (t: string) => (t === 'E-books' ? 'eBook' : t.replace(/s$/, ''));
const LEAF = require('@/assets/images/maple-leaf.png') as number;

export function Tag({ text }: { text: string }) {
  const t = TAG[text] ?? TAG.Mathematics;
  return <Text style={[styles.tag, { backgroundColor: t.bg, color: t.fg }]}>{text}</Text>;
}

export function Head({ icon, color, title, sub, link = 'View All', onLink, leaf = false }: { icon: IconName; color: string; title: string; sub?: string; link?: string; onLink?: () => void; leaf?: boolean }) {
  return (
    <View style={styles.head}>
      {leaf ? <Image decorative source={LEAF} style={styles.headLeaf} contentFit="contain" /> : <Icon name={icon} size={16} color={color} />}
      <View style={styles.flex}>
        <Text style={styles.headTitle}>{title}</Text>
        {sub ? <Text style={styles.headSub}>{sub}</Text> : null}
      </View>
      <Pressable style={styles.link} onPress={onLink} accessibilityRole="link" hitSlop={8}>
        <Text style={styles.linkText}>{link}</Text>
        <Icon name="chevronRight" size={11} color={BLUE} />
      </Pressable>
    </View>
  );
}

export function Hero({ hub, s }: { hub: Hub; s: ShelfState }) {
  return (
    <View style={styles.hero}>
      {hub.hero !== null ? <Image source={hub.hero} style={styles.fill} contentFit="cover" accessibilityLabel="A girl dreaming in front of a bookshelf" /> : null}
      <View style={styles.heroCopy}>
        <Text style={styles.heroTitle} {...PAGE_TITLE}>
          Digital Library
        </Text>
        <Text style={styles.heroTag}>Uganda CBC · P4–S6</Text>
        <Text style={styles.heroText}>CBC-aligned textbooks, notes, past papers and videos organized by level, class, subject and topic.</Text>
        <View style={styles.heroSearch}>
          <Icon name="search" size={15} color={BODY} />
          <TextInput style={styles.heroInput} value={s.query} onChangeText={s.setQuery} placeholder="Search books, topics, or authors..." placeholderTextColor={Maple.secondary} accessibilityLabel="Search the library" />
          <View style={styles.heroBtn}>
            <Icon name="search" size={17} color={Maple.surface} />
          </View>
        </View>
      </View>
    </View>
  );
}

/**
 * What a subject tile and View All do. The subject pages are a learner's own, so a learner opens them; anyone else
 * (a teacher, parent, school or Maple) sees that subject's resources here, and View All shows every subject's again.
 */
function useSubjectLinks(s: ShelfState) {
  const me = useMe().data;
  const learner = me == null || me.role === 'student';
  return {
    open: (name: string) => (learner ? router.push(subjectHrefFor(name)) : s.subject !== name && s.setSubject(name)),
    all: () => (learner ? router.push('/learn/subjects') : s.subject != null && s.setSubject(undefined)),
  };
}

/** Subject tiles the row has room for; View All opens the rest. */
const SUBJECT_TILES = 10;

export function Subjects({ hub, s }: { hub: Hub; s: ShelfState }) {
  const links = useSubjectLinks(s);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.subjects}>
      {hub.subjects.slice(0, SUBJECT_TILES).map((x) => {
        const on = s.subject === x.name;
        return (
          <Pressable key={x.name} style={[styles.subject, on && styles.subjectOn]} onPress={() => links.open(x.name)} accessibilityRole="link" accessibilityHint="Opens the subject's resources">
            <ArtBox art={x.icon} style={styles.subjectIcon} />
            <Text style={styles.subjectName} numberOfLines={1}>
              {x.name}
            </Text>
            <Text style={styles.subjectCount} numberOfLines={1}>
              {x.count}
            </Text>
          </Pressable>
        );
      })}
      <Pressable style={styles.subject} onPress={links.all} accessibilityRole="link">
        <Icon name="chevronRight" size={22} color={BLUE} />
        <Text style={styles.subjectName} numberOfLines={1}>
          View All
        </Text>
        <Text style={styles.subjectCount} numberOfLines={1}>
          {`${hub.subjects.length} ${hub.subjects.length === 1 ? 'Subject' : 'Subjects'}`}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

export function Levels({ hub, s }: { hub: Hub; s: ShelfState }) {
  const band = s.level.startsWith('Primary')
    ? 'Primary (P4–P7 · Maple CBC)'
    : s.level === 'Senior 5' || s.level === 'Senior 6'
      ? 'Advanced Secondary (S5–S6 · UNEB)'
      : 'Lower Secondary (S1–S4 · CBC)';
  return (
    <View style={styles.levelsWrap}>
      <View style={styles.levels}>
        <Text style={styles.levelsTitle}>{`Browse by Class · ${band}`}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.levelRow} accessibilityRole="tablist" accessibilityLabel="Browse by Class">
          {hub.levels.map((lv) => {
            const on = lv === s.level;
            return (
              <Pressable key={lv} style={[styles.level, on && styles.levelOn]} onPress={() => s.setLevel(lv)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                <Text style={[styles.levelText, on && styles.white]}>{lv}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      {s.topics.length > 0 ? (
        <View style={styles.levels}>
          <Text style={styles.topicTitle}>Topic</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.levelRow} accessibilityRole="tablist" accessibilityLabel="Browse by topic">
            <Pressable style={[styles.level, !s.topic && styles.levelOn]} onPress={() => s.setTopic(undefined)} accessibilityRole="tab" accessibilityState={{ selected: !s.topic }}>
              <Text style={[styles.levelText, !s.topic && styles.white]}>All topics</Text>
            </Pressable>
            {s.topics.map((tp) => {
              const on = tp === s.topic;
              return (
                <Pressable key={tp} style={[styles.level, on && styles.levelOn]} onPress={() => s.setTopic(tp)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                  <Text style={[styles.levelText, on && styles.white]}>{tp}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

/** The "Recommended for You" card: landscape thumbnail, title, NCDC topic & level, subject tag, rating and type. */
export function BookCard({ b, small = false }: { b: Book; small?: boolean }) {
  return (
    <Pressable style={[styles.card, small && styles.cardS]} onPress={() => openShelfBook(b)} accessibilityRole="link">
      <ArtBox art={b.cover} style={small ? styles.coverS : styles.cover} />
      <Text style={[styles.cardTitle, small && styles.cardTitleS]} numberOfLines={3}>
        {b.title}
      </Text>
      {b.topic ? (
        <Text style={styles.uploader} numberOfLines={1}>
          {`${b.level} · ${b.topic}`}
        </Text>
      ) : null}
      <View style={styles.cardTags}>
        <Tag text={b.tag} />
        {small ? null : <Text style={styles.cardType}>{typeLabel(b.type)}</Text>}
      </View>
      <View style={styles.cardStats}>
        {/* A book from the API nobody has opened or rated yet shows only who uploaded it. */}
        {b.source && b.views === 0 && b.rating === 0 ? (
          <Text style={styles.uploader} numberOfLines={1}>
            {b.uploader}
          </Text>
        ) : (
          <ContentStats e={b} size={small ? 9.5 : 10.5} />
        )}
      </View>
      {b.approved ? (
        <View style={styles.approved}>
          <Icon name="check" size={small ? 10 : 11} color={Maple.successText} />
          <Text style={styles.approvedText}>Academically Approved</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** A white section with a heading and one row of book cards; the arrow scrolls the row. */
export function Shelf({ title, sub, books, leaf = false, icon = 'book', color = NAVY, small = false, onAll }: { title: string; sub?: string; books: readonly Book[]; leaf?: boolean; icon?: IconName; color?: string; small?: boolean; onAll?: () => void }) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const [x, setX] = useState(0);
  const step = small ? 3 * 104 : 3 * 133;
  // A shelf with nothing on it (on the API, until people use the library) isn't drawn.
  if (books.length === 0) return null;
  return (
    <View style={[styles.shelf, small && styles.shelfP]}>
      <Head leaf={leaf} icon={icon} color={color} title={title} sub={sub} link={small ? 'See All' : 'View All'} onLink={onAll} />
      <View>
        <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={small ? styles.shelfRowP : styles.shelfRow} onScroll={(e) => setX(e.nativeEvent.contentOffset.x)} scrollEventThrottle={64}>
          {books.map((bk) => (
            <BookCard key={bk.id} b={bk} small={small} />
          ))}
        </ScrollView>
        {small ? null : (
          <Pressable style={styles.shelfNext} onPress={() => ref.current?.scrollTo({ x: x + step, animated: !prefersReducedMotion() })} accessibilityRole="button" accessibilityLabel={`More in ${title}`}>
            <Icon name="chevronRight" size={14} color={BLUE} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function ContinueItem({ b, progress, thumb }: { b: Book; progress: number; thumb: Art }) {
  const pct = Math.round(progress * 100);
  return (
    <Pressable style={styles.cont} onPress={() => openShelfBook(b)} accessibilityRole="link">
      <ArtBox art={thumb} style={styles.contCover} />
      <View style={styles.flex}>
        <Text style={styles.contTitle} numberOfLines={2}>
          {b.title}
        </Text>
        <Text style={styles.contSub}>{`${b.level} • ${b.subject}`}</Text>
        <View style={styles.contBar}>
          <View style={styles.flex}>
            <Bar value={progress} color={BLUE} track={Maple.blueSelected} height={6} />
          </View>
          <Text style={styles.contPct}>{`${pct}%`}</Text>
        </View>
      </View>
    </Pressable>
  );
}

export function CompletedItem({ b, on, thumb }: { b: Book; on: string; thumb: Art }) {
  return (
    <Pressable style={styles.cont} onPress={() => openShelfBook(b)} accessibilityRole="link" accessibilityLabel={on ? `${b.title}, completed ${on}` : `${b.title}, completed`}>
      <ArtBox art={thumb} style={styles.contCover} />
      <View style={styles.flex}>
        <Text style={styles.contTitle} numberOfLines={3}>
          {b.title}
        </Text>
        <Text style={styles.contSub}>{`${b.level} • ${b.subject}`}</Text>
        <Text style={styles.contSub}>{on ? `Completed ${on}` : 'Completed'}</Text>
      </View>
      <View style={[styles.done, styles.doneSmall]}>
        <Icon name="check" size={12} color={Maple.surface} />
      </View>
    </Pressable>
  );
}

/** Side panel: a title row with a "View All" link above its children. */
export function SidePanel({ title, icon, onAll, children }: { title: string; icon?: ReactNode; onAll?: () => void; children: ReactNode }) {
  return (
    <View style={styles.sidePanel}>
      <View style={styles.panelHead}>
        {icon}
        <Text style={[styles.panelTitle, styles.flex]}>{title}</Text>
        <Pressable style={styles.link} onPress={onAll} accessibilityRole="link" hitSlop={8}>
          <Text style={styles.linkText}>View All</Text>
          <Icon name="chevronRight" size={11} color={BLUE} />
        </Pressable>
      </View>
      {children}
    </View>
  );
}

export function DoneMark() {
  return (
    <View style={[styles.done, styles.doneHead]}>
      <Icon name="check" size={12} color={Maple.surface} />
    </View>
  );
}

const SHORT: Record<string, string> = { Mathematics: 'Math', 'Religious Education': 'R.E.' };

/** "My Subjects": tiles with counts; the last tile shows every subject. */
export function MySubjects({ hub, s, phone = false }: { hub: Hub; s: ShelfState; phone?: boolean }) {
  const order = ['Mathematics', 'English', 'Integrated Science', 'Science', 'Biology', 'Physics', 'Chemistry', 'Social Studies', 'Geography', 'History', 'ICT', 'Religious Education'];
  const list = order.map((n) => hub.subjects.find((x) => x.name === n)).filter((x): x is Hub['subjects'][number] => x != null);
  const shown = phone ? list.slice(0, 5) : list.slice(0, 8);
  const links = useSubjectLinks(s);
  return (
    <View style={phone ? styles.mySubjectsP : styles.mySubjects}>
      {shown.map((x) => {
        const on = s.subject === x.name;
        return (
          <Pressable key={x.name} style={[phone ? styles.mySubjectP : styles.mySubject, on && styles.subjectOn]} onPress={() => links.open(x.name)} accessibilityRole="link" accessibilityHint="Opens the subject's resources">
            <ArtBox art={x.icon} style={phone ? styles.mySubjectIconP : styles.mySubjectIcon} />
            <Text style={styles.mySubjectName} numberOfLines={2}>
              {phone ? (x.name === 'Social Studies' ? 'Social\nStudies' : SHORT[x.name] ?? x.name) : x.name === 'Religious Education' ? 'R.E.' : x.name}
            </Text>
            {phone ? null : <Text style={styles.mySubjectCount}>{x.count.replace(' resources', '')}</Text>}
          </Pressable>
        );
      })}
      {phone ? null : (
        <Pressable style={styles.mySubject} onPress={links.all} accessibilityRole="link">
          <Icon name="chevronRight" size={22} color={BLUE} />
          <Text style={[styles.mySubjectName, styles.blue]}>View All</Text>
          <Text style={styles.mySubjectCount}>{`${hub.subjects.length} ${hub.subjects.length === 1 ? 'Subject' : 'Subjects'}`}</Text>
        </Pressable>
      )}
    </View>
  );
}

function Check({ label, on, onPress, chevron = false }: { label: string; on: boolean; onPress: () => void; chevron?: boolean }) {
  return (
    <Pressable style={styles.check} onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
      <View style={[styles.box, on && styles.boxOn]}>{on ? <Icon name="check" size={11} color={Maple.surface} /> : null}</View>
      <Text style={styles.checkText}>{label}</Text>
      {chevron ? <Icon name="chevronRight" size={12} color={INK} /> : null}
    </Pressable>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>{title}</Text>
      {children}
    </View>
  );
}

/** My Library's rows open the book the learner is reading now, where saved books, bookmarks and notes live. */
export function MyLibrary({ hub }: { hub: Hub }) {
  const current = hub.continue[0]?.id;
  const openCurrent = () => {
    if (current) openBook(current);
  };
  return (
    <View>
      <View style={styles.panelHead}>
        <Text style={styles.panelTitle}>My Library</Text>
        <Pressable onPress={openCurrent} accessibilityRole="link" hitSlop={8}>
          <Text style={styles.linkText}>View All</Text>
        </Pressable>
      </View>
      {hub.myLibrary.map((m) => (
        <Pressable key={m.title} style={styles.my} onPress={openCurrent} accessibilityRole="link">
          <ArtBox art={m.icon} style={styles.myIcon} />
          <View style={styles.flex}>
            <Text style={styles.myTitle}>{m.title}</Text>
            <Text style={styles.myMeta}>{m.meta}</Text>
          </View>
          <Icon name="chevronRight" size={13} color={INK} />
        </Pressable>
      ))}
    </View>
  );
}

/** Resource type, language and publisher ticks; "All Types" clears the type ticks. */
export function Filters({ hub, s }: { hub: Hub; s: ShelfState }) {
  return (
    <View>
      <View style={styles.panelHead}>
        <Icon name="listBullet" size={15} color={NAVY} />
        <Text style={[styles.panelTitle, styles.flex]}>Filters</Text>
        <Pressable onPress={s.reset} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.linkText}>Reset</Text>
        </Pressable>
      </View>
      <Group title="Resource Type">
        <Check label="All Types" on={s.types.length === 0} onPress={s.allTypes} chevron />
        {hub.filters.types.map(([t, n]) => (
          <Check key={t} label={`${t} (${n.toLocaleString('en-US')})`} on={s.types.includes(t)} onPress={() => s.toggleType(t)} />
        ))}
      </Group>
      <Group title="Language">
        {hub.filters.languages.map((x, i) => (
          <Check key={x} label={x} on={s.languages.includes(x)} onPress={() => s.toggleLanguage(x)} chevron={i === 0} />
        ))}
      </Group>
      <Group title="Publisher">
        {hub.filters.publishers.map((x, i) => (
          <Check key={x} label={x} on={s.publishers.includes(x)} onPress={() => s.togglePublisher(x)} chevron={i === 0} />
        ))}
      </Group>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  white: { color: Maple.surface },
  fill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  tag: {
    ...TypeScale.meta,
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    fontWeight: '600',
    overflow: 'hidden',
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headTitle: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy, letterSpacing: -0.2 },
  headSub: { ...TypeScale.meta, marginTop: 2, color: Maple.secondary },
  // At least 24px tall and clear of its neighbours, so it meets the target size (WCAG 2.5.8).
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 24 },
  linkText: { ...TypeScale.meta, fontWeight: '600', color: BLUE },
  hero: { height: 180, borderRadius: 10, overflow: 'hidden', backgroundColor: Palette.blue950i },
  heroCopy: { position: 'absolute', left: 268, top: 18, width: 390 },
  heroTitle: { ...TypeScale.pageTitle, fontWeight: '800', color: Maple.surface, letterSpacing: -0.4 },
  heroTag: { ...TypeScale.cardTitle, marginTop: 2, fontWeight: '600', color: Palette.yellow400 },
  heroText: { ...TypeScale.bodySecondary, marginTop: 6, color: Maple.onBlueMuted },
  heroSearch: { height: 34, flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingLeft: 10, borderRadius: 4, backgroundColor: Maple.surface, overflow: 'hidden' },
  heroInput: { ...TypeScale.meta, flex: 1, height: 32, paddingVertical: 0, color: INK },
  heroBtn: { width: 38, height: 34, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blue },
  subjects: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  subject: { minWidth: 96, height: 82, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 10, borderRadius: 8, backgroundColor: Maple.blueSoft, borderWidth: 1, borderColor: Maple.blueSelected },
  subjectOn: { borderColor: BLUE, backgroundColor: Maple.blueSoft },
  subjectIcon: { width: 26, height: 26, marginBottom: 2 },
  subjectName: { ...TypeScale.meta, fontWeight: '600', color: INK, textAlign: 'center' },
  subjectCount: { ...TypeScale.meta, fontSize: 11, color: Maple.secondary, fontVariant: ['tabular-nums'] },
  levelsWrap: { gap: 8 },
  levels: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  levelsTitle: { ...TypeScale.cardTitle, flexShrink: 0, fontWeight: '700', color: Maple.navy, letterSpacing: -0.2 },
  topicTitle: { ...TypeScale.meta, flexShrink: 0, fontWeight: '700', color: Maple.secondary },
  levelRow: { gap: 6 },
  level: { height: 26, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 5, backgroundColor: Maple.blueSelected },
  levelOn: { backgroundColor: Maple.blue },
  levelText: { ...TypeScale.meta, fontWeight: '600', color: Maple.navy },
  card: { width: 126, padding: 4, paddingBottom: 7, borderRadius: 6, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  cardS: { width: 98, padding: 0, borderWidth: 0, backgroundColor: 'transparent' },
  cover: { width: 116, height: 88, borderRadius: 5 },
  artTile: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSoft, overflow: 'hidden' },
  artBlank: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blue, overflow: 'hidden' },
  uploader: { ...TypeScale.meta, fontWeight: '500', color: Maple.secondary },
  coverS: { width: 98, height: 78, borderRadius: 5 },
  cardTitle: { ...TypeScale.meta, marginTop: 6, minHeight: 34, paddingHorizontal: 1, fontWeight: '600', color: Maple.navy },
  cardTitleS: { ...TypeScale.meta, minHeight: 32, paddingHorizontal: 0, fontWeight: '600', color: Maple.navy },
  cardTags: { flexDirection: 'row', alignItems: 'center', marginTop: 3, paddingHorizontal: 2 },
  cardLevel: { ...TypeScale.meta, color: Maple.secondary },
  cardStats: { marginTop: 6, paddingHorizontal: 2 },
  approved: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4, paddingHorizontal: 2 },
  approvedText: { ...TypeScale.meta, flexShrink: 1, fontWeight: '600', color: Maple.successText },
  cardType: { ...TypeScale.meta, marginLeft: 'auto', color: Maple.secondary },
  cont: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Maple.blueSelected },
  contCover: { width: 46, height: 44, borderRadius: 4 },
  contSub: { ...TypeScale.meta, marginTop: 2, color: Maple.secondary },
  contBar: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 7 },
  contPct: { ...TypeScale.meta, fontWeight: '700', color: Maple.navy, fontVariant: ['tabular-nums'] },
  panelHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 8 },
  panelTitle: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy, letterSpacing: -0.2 },
  my: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Maple.blueSelected },
  myIcon: { width: 34, height: 34 },
  myTitle: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  myMeta: { ...TypeScale.meta, marginTop: 2, color: Maple.secondary },
  group: { paddingTop: 8, marginTop: 4, borderTopWidth: 1, borderTopColor: Maple.blueSelected },
  groupTitle: { ...TypeScale.label, marginBottom: 6, fontWeight: '700', color: Maple.navy },
  check: { flexDirection: 'row', alignItems: 'center', gap: 9, height: 24 },
  box: { width: 15, height: 15, alignItems: 'center', justifyContent: 'center', borderRadius: 3, borderWidth: 1.5, borderColor: Maple.faint },
  boxOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  checkText: { ...TypeScale.meta, flex: 1, fontWeight: '500', color: INK },
  blue: { color: BLUE },
  headLeaf: { width: 18, height: 18 },
  contTitle: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  shelf: { paddingTop: 12, paddingHorizontal: 12, paddingBottom: 10, borderRadius: 8, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  shelfP: { padding: 0, borderWidth: 0, backgroundColor: 'transparent' },
  shelfRow: { gap: 7.5, marginTop: 10, paddingRight: 8 },
  shelfRowP: { gap: 6, marginTop: 10 },
  shelfNext: { position: 'absolute', right: -6, top: 48, width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 13, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  done: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: Maple.successText },
  doneSmall: { width: 18, height: 18, marginLeft: -4 },
  doneHead: { width: 22, height: 22, borderRadius: 11 },
  sidePanel: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6, borderRadius: 8, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  mySubjects: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  mySubject: { width: 60, height: 58, alignItems: 'center', justifyContent: 'center', gap: 1, borderRadius: 6, backgroundColor: Maple.blueSoft },
  mySubjectIcon: { width: 24, height: 24, marginBottom: 3 },
  mySubjectName: { ...TypeScale.meta, fontWeight: '600', color: Maple.navy, textAlign: 'center' },
  mySubjectCount: { ...TypeScale.meta, color: Maple.secondary, fontVariant: ['tabular-nums'] },
  mySubjectsP: { flexDirection: 'row', justifyContent: 'space-between' },
  mySubjectP: { width: 58, alignItems: 'center', gap: 4 },
  mySubjectIconP: { width: 34, height: 34 },
});
