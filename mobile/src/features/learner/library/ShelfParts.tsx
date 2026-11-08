import { Image } from '@/components/picture';
import { router } from 'expo-router';
import { type ComponentRef, type ReactNode, useRef, useState } from 'react';
import { type ImageStyle, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { Bar } from '@/features/learner/dashboard/DashParts';
import { ContentStats } from '@/features/shared/ContentStats';
import { statsSpoken } from '@/lib/engagement';
import type { IconName } from '@/lib/icons';
import type { Art } from '@/lib/library/hub';
import { toast } from '@/lib/toast';

import type { Book, Hub, ShelfState } from './useShelf';
import { Maple } from '@/constants/maple';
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
  Science: { bg: Maple.blueSelected, fg: Maple.blue },
  'Social Studies': { bg: Maple.warningSoft, fg: Maple.warningText },
  ICT: { bg: Maple.blueSelected, fg: Maple.blueHover },
  'R.E.': { bg: Maple.warningSoft, fg: Maple.warningText },
  'Life Skills': { bg: Maple.successSoft, fg: Maple.successText },
  'Mixed Subjects': { bg: Maple.blueSelected, fg: Maple.blueHover },
};

/** Every sample book, video and resource opens in the book reader. */
export const openBook = (id: string) => router.push({ pathname: '/learn/library/[id]', params: { id } });

/** A book from the library API opens its file or link; a sample book opens in the book reader. */
async function openShelfBook(b: Book) {
  if (!b.source) {
    openBook(b.id);
    return;
  }
  if (!b.source.href) {
    toast('This item has no file or link yet.');
    return;
  }
  try {
    await Linking.openURL(b.source.href);
  } catch {
    toast('Could not open this on this device.');
  }
}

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
        <Text style={styles.heroTag}>Read. Explore. Learn. Grow.</Text>
        <Text style={styles.heroText}>Thousands of e-books, articles, videos and resources organized by subject and level to support your learning journey.</Text>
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

export function Subjects({ hub, s }: { hub: Hub; s: ShelfState }) {
  return (
    <View style={styles.subjects}>
      {hub.subjects.map((x) => {
        const on = s.subject === x.name;
        return (
          <Pressable key={x.name} style={[styles.subject, on && styles.subjectOn]} onPress={() => s.setSubject(x.name)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${x.name}, ${x.count}`}>
            <ArtBox art={x.icon} style={styles.subjectIcon} />
            <Text style={styles.subjectName} numberOfLines={2}>
              {x.name}
            </Text>
            <Text style={styles.subjectCount}>{x.count}</Text>
          </Pressable>
        );
      })}
      <Pressable style={styles.subject} onPress={() => s.setSubject(undefined)} accessibilityRole="button">
        <Icon name="chevronRight" size={22} color={BLUE} />
        <Text style={styles.subjectName}>View All</Text>
        <Text style={styles.subjectCount}>{`${hub.subjects.length} ${hub.subjects.length === 1 ? 'Subject' : 'Subjects'}`}</Text>
      </Pressable>
    </View>
  );
}

export function Levels({ hub, s }: { hub: Hub; s: ShelfState }) {
  return (
    <View style={styles.levels}>
      <Text style={styles.levelsTitle}>Browse by Level</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.levelRow}>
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
  );
}

/** The "Recommended for You" card: landscape thumbnail, title, subject tag, rating and type. Every shelf row uses it. */
export function BookCard({ b, small = false }: { b: Book; small?: boolean }) {
  return (
    <Pressable style={[styles.card, small && styles.cardS]} onPress={() => openShelfBook(b)} accessibilityRole="link" accessibilityLabel={`${b.title}, ${b.subject}, ${typeLabel(b.type)}. ${b.source ? `Uploaded by ${b.uploader}` : statsSpoken(b)}`}>
      <ArtBox art={b.cover} style={small ? styles.coverS : styles.cover} />
      <Text style={[styles.cardTitle, small && styles.cardTitleS]} numberOfLines={2}>
        {b.title}
      </Text>
      <View style={styles.cardTags}>
        <Tag text={b.tag} />
        {small ? null : <Text style={styles.cardType}>{typeLabel(b.type)}</Text>}
      </View>
      <View style={styles.cardStats}>
        {/* Books from the API have no views or ratings yet: only who uploaded them. */}
        {b.source ? (
          <Text style={[styles.uploader, { fontSize: small ? 8.5 : 9 }]} numberOfLines={1}>
            {b.uploader}
          </Text>
        ) : (
          <ContentStats e={b} size={small ? 8.5 : 9} />
        )}
      </View>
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

export function ContinueItem({ b, progress, thumb }: { b: Book; progress: number; thumb: number | null }) {
  const pct = Math.round(progress * 100);
  return (
    <Pressable style={styles.cont} onPress={() => openShelfBook(b)} accessibilityRole="link" accessibilityLabel={`Continue ${b.title}, ${pct}%`}>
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

export function CompletedItem({ b, on, thumb }: { b: Book; on: string; thumb: number | null }) {
  return (
    <Pressable style={styles.cont} onPress={() => openShelfBook(b)} accessibilityRole="link" accessibilityLabel={on ? `${b.title}, completed ${on}` : `${b.title}, completed`}>
      <ArtBox art={thumb} style={styles.contCover} />
      <View style={styles.flex}>
        <Text style={styles.contTitle} numberOfLines={2}>
          {b.title}
        </Text>
        <Text style={styles.contSub} numberOfLines={1}>{`${b.level} • ${b.subject}`}</Text>
        <Text style={styles.contSub} numberOfLines={1}>{on ? `Completed ${on}` : 'Completed'}</Text>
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
  const order = ['Mathematics', 'English', 'Science', 'Social Studies', 'ICT', 'Life Skills', 'Religious Education', 'Languages'];
  const list = order.map((n) => hub.subjects.find((x) => x.name === n)).filter((x): x is Hub['subjects'][number] => x != null);
  const shown = phone ? list.slice(0, 5) : list;
  return (
    <View style={phone ? styles.mySubjectsP : styles.mySubjects}>
      {shown.map((x) => {
        const on = s.subject === x.name;
        return (
          <Pressable key={x.name} style={[phone ? styles.mySubjectP : styles.mySubject, on && styles.subjectOn]} onPress={() => s.setSubject(x.name)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${x.name}, ${x.count}`}>
            <ArtBox art={x.icon} style={phone ? styles.mySubjectIconP : styles.mySubjectIcon} />
            <Text style={styles.mySubjectName} numberOfLines={2}>
              {phone ? (x.name === 'Social Studies' ? 'Social\nStudies' : SHORT[x.name] ?? x.name) : x.name === 'Religious Education' ? 'R.E.' : x.name}
            </Text>
            {phone ? null : <Text style={styles.mySubjectCount}>{x.count.replace(' resources', '')}</Text>}
          </Pressable>
        );
      })}
      {phone ? null : (
        <Pressable style={styles.mySubject} onPress={() => s.setSubject(undefined)} accessibilityRole="button">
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

/** The book the learner is reading now; My Library rows open it, where saved books, bookmarks and notes live. */
const CURRENT_BOOK = 'fractions';

export function MyLibrary({ hub }: { hub: Hub }) {
  return (
    <View>
      <View style={styles.panelHead}>
        <Text style={styles.panelTitle}>My Library</Text>
        <Pressable onPress={() => openBook(CURRENT_BOOK)} accessibilityRole="link" hitSlop={8}>
          <Text style={styles.linkText}>View All</Text>
        </Pressable>
      </View>
      {hub.myLibrary.map((m) => (
        <Pressable key={m.title} style={styles.my} onPress={() => openBook(CURRENT_BOOK)} accessibilityRole="link" accessibilityLabel={`${m.title}, ${m.meta}`}>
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
  tag: { alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, fontSize: 9.5, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headTitle: { fontSize: 14, fontWeight: '700', color: NAVY },
  headSub: { marginTop: 2, fontSize: 11.5, color: BODY },
  // 24px tall to click (WCAG 2.5.8) without moving the row: the padding is taken back by the margin.
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 24, paddingVertical: 5, marginVertical: -5 },
  linkText: { fontSize: 11, color: BLUE },
  hero: { height: 180, borderRadius: 10, overflow: 'hidden', backgroundColor: Palette.blue950i },
  heroCopy: { position: 'absolute', left: 268, top: 20, width: 372 },
  heroTitle: { fontSize: 39, lineHeight: 44, fontWeight: '800', color: Maple.surface, letterSpacing: -0.6 },
  heroTag: { marginTop: 2, fontSize: 17.5, color: Maple.surface },
  heroText: { marginTop: 9, fontSize: 12.5, lineHeight: 17, color: Maple.surface },
  heroSearch: { height: 33, flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, paddingLeft: 10, borderRadius: 4, backgroundColor: Maple.surface, overflow: 'hidden' },
  heroInput: { flex: 1, height: 32, paddingVertical: 0, fontSize: 11.5, color: INK },
  heroBtn: { width: 38, height: 33, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blue },
  subjects: { flexDirection: 'row', gap: 6 },
  subject: { flex: 1, height: 74, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 8, backgroundColor: Maple.blueSoft, borderWidth: 1, borderColor: Maple.blueSelected },
  subjectOn: { borderColor: BLUE, backgroundColor: Maple.blueSoft },
  subjectIcon: { width: 28, height: 28, marginBottom: 6 },
  subjectName: { fontSize: 10.5, color: INK },
  subjectCount: { fontSize: 9, color: BODY },
  levels: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  levelsTitle: { flexShrink: 0, fontSize: 13.5, fontWeight: '700', color: NAVY },
  levelRow: { gap: 6 },
  level: { height: 24, justifyContent: 'center', paddingHorizontal: 9, borderRadius: 5, backgroundColor: Maple.blueSelected },
  levelOn: { backgroundColor: Maple.blue },
  levelText: { fontSize: 9.5, color: NAVY },
  card: { width: 126, padding: 4, paddingBottom: 7, borderRadius: 6, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  cardS: { width: 98, padding: 0, borderWidth: 0, backgroundColor: 'transparent' },
  cover: { width: 116, height: 88, borderRadius: 5 },
  artTile: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSoft, overflow: 'hidden' },
  artBlank: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blue, overflow: 'hidden' },
  uploader: { fontWeight: '500', color: BODY },
  coverS: { width: 98, height: 78, borderRadius: 5 },
  cardTitle: { marginTop: 8, minHeight: 28, paddingHorizontal: 1, fontSize: 10, lineHeight: 14, letterSpacing: -0.25, fontWeight: '500', color: NAVY },
  cardTitleS: { minHeight: 26, paddingHorizontal: 0, fontSize: 10, lineHeight: 13 },
  cardTags: { flexDirection: 'row', alignItems: 'center', marginTop: 3, paddingHorizontal: 2 },
  cardLevel: { fontSize: 9, color: BODY },
  cardStats: { marginTop: 6, paddingHorizontal: 2 },
  cardType: { marginLeft: 'auto', fontSize: 10, color: INK },
  cont: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Maple.blueSelected },
  contCover: { width: 46, height: 44, borderRadius: 4 },
  contSub: { marginTop: 2, fontSize: 9.5, color: BODY, letterSpacing: -0.15 },
  contBar: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 7 },
  contPct: { fontSize: 10.5, color: BODY },
  panelHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 8 },
  panelTitle: { fontSize: 14.5, fontWeight: '700', color: NAVY },
  my: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Maple.blueSelected },
  myIcon: { width: 34, height: 34 },
  myTitle: { fontSize: 11.5, fontWeight: '500', color: NAVY },
  myMeta: { marginTop: 2, fontSize: 10, color: BODY },
  group: { paddingTop: 8, marginTop: 4, borderTopWidth: 1, borderTopColor: Maple.blueSelected },
  groupTitle: { marginBottom: 6, fontSize: 11.5, fontWeight: '600', color: NAVY },
  check: { flexDirection: 'row', alignItems: 'center', gap: 9, height: 22 },
  box: { width: 15, height: 15, alignItems: 'center', justifyContent: 'center', borderRadius: 3, borderWidth: 1.5, borderColor: Maple.faint },
  boxOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  checkText: { flex: 1, fontSize: 11, color: INK },
  blue: { color: BLUE },
  headLeaf: { width: 18, height: 18 },
  contTitle: { fontSize: 10.5, letterSpacing: -0.15, fontWeight: '500', color: NAVY },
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
  mySubjectName: { fontSize: 9.5, color: NAVY, textAlign: 'center' },
  mySubjectCount: { fontSize: 9, color: BODY },
  mySubjectsP: { flexDirection: 'row', justifyContent: 'space-between' },
  mySubjectP: { width: 58, alignItems: 'center', gap: 4 },
  mySubjectIconP: { width: 34, height: 34 },
});
