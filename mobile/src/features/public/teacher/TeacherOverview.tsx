/**
 * The Overview of a teacher's page as Edwin's mockup draws it (18 Dec 2026): the About card with the teacher's
 * topics, their upcoming sessions and their courses, and the student reviews under it. The pieces are shared with
 * the other tabs (TeacherSections.tsx).
 */
import { Image } from '@/components/picture';
import { type Href, router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { formatMoney } from '@/lib/finance/fees';
import type { IconName } from '@/lib/icons';
import { isServed } from '@/lib/served';

import { Brand, CARD_SHADOW, TINTS } from '../palette';
import { sessionWhen } from './sessions';
import type { TeacherCourse, TeacherPage, TeacherReview, UpcomingSession } from './types';

const MAX_STARS = 5;
/** The Overview shows the first two of each list; View all opens their tab. */
export const OVERVIEW_ITEMS = 2;
const AVATAR_TINTS = [TINTS.blue, TINTS.purple, TINTS.green, TINTS.amber] as const;

/** The teacher's first name, without a title ("Ms. Sarah Kimani" and "Mr Daniel Kato" give "Sarah" and "Daniel"). */
export function firstName(name: string): string {
  return name.trim().replace(/^(Mr|Ms|Mrs|Miss|Dr|Tr|Prof)\.?\s+/, '').split(' ')[0];
}

/** The mockup's icon for a topic chip. */
export function topicIcon(topic: string): IconName {
  const t = topic.toLowerCase();
  if (t.includes('algebra')) return 'sigma';
  if (t.includes('geometr')) return 'triangle';
  if (t.includes('fraction')) return 'pie';
  return 'book';
}

export function SectionTitle({ title, onViewAll, big }: { title: string; onViewAll?: () => void; big?: boolean }) {
  return (
    <View style={styles.between}>
      <Text style={big ? styles.cardTitle : styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {onViewAll ? (
        <Pressable style={styles.viewAll} onPress={onViewAll} accessibilityRole="link" accessibilityLabel={`View all ${title.toLowerCase()}`}>
          <Text style={styles.link}>View all</Text>
          <Icon name="arrowRight" size={16} color={Brand.blue} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function TopicChips({ tags }: { tags: readonly string[] }) {
  if (tags.length === 0) return null;
  return (
    <View style={styles.chips}>
      {tags.map((tag) => (
        <View key={tag} style={styles.chip}>
          <Icon name={topicIcon(tag)} size={15} color={Brand.ink} />
          <Text style={styles.chipText}>{tag}</Text>
        </View>
      ))}
    </View>
  );
}

interface RegisterProps {
  registered: readonly string[];
  onRegister: (u: UpcomingSession) => void;
}

/** The sessions as the mockup's rows: date badge, title, kind, time and length, price or Free, and Register. */
export function UpcomingRows({ items, wide, registered, onRegister }: { items: readonly UpcomingSession[]; wide: boolean } & RegisterProps) {
  return (
    <View style={styles.rows}>
      {items.map((u, i) => {
        const when = sessionWhen(u.startsAt);
        const done = registered.includes(u.key);
        const kind = u.kind === 'group' ? 'Group tutoring' : 'Live class';
        const price = u.priceUGX > 0 ? formatMoney(u.priceUGX, 'UGX') : 'Free';
        return (
          <View key={u.key} style={[styles.session, i > 0 && styles.sessionLine, !wide && styles.sessionNarrow]}>
            <View style={styles.sessionLead}>
              <View style={styles.dateBadge} accessible accessibilityLabel={`${when.month} ${when.day}`}>
                <Text style={styles.dateMonth}>{when.month}</Text>
                <Text style={styles.dateDay}>{when.day}</Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.flex}>
                <Text style={styles.sessionTitle} numberOfLines={1}>
                  {u.title}
                </Text>
                <Text style={styles.muted} numberOfLines={1}>{`${kind}  ·  ${when.time}  ·  ${u.minutes} min`}</Text>
              </View>
            </View>
            <View style={styles.sessionEnd}>
              <Text style={[styles.price, u.priceUGX === 0 && styles.free]}>{price}</Text>
              <Pressable
                style={[styles.register, done && styles.registerDone]}
                disabled={done}
                onPress={() => onRegister(u)}
                accessibilityRole="button"
                accessibilityLabel={done ? `Registered for ${u.title}` : `Register for ${u.title}`}>
                <Text style={styles.registerText}>{done ? 'Registered' : 'Register'}</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** Where a course opens: its own page when a build serves it (the sample opens its one course page). */
function courseHref(t: TeacherPage, c: TeacherCourse): Href | undefined {
  const href = c.href ?? (t.courseSlug ? (`/courses/${t.courseSlug}` as const) : undefined);
  return href && isServed(href) ? href : undefined;
}

function CourseTile({ t, c }: { t: TeacherPage; c: TeacherCourse }) {
  const href = courseHref(t, c);
  const body = (
    <>
      <View style={[styles.courseThumb, { backgroundColor: c.tint ?? Brand.blueSoft }]}>
        {c.photo ? <Image decorative source={c.photo} style={styles.fill} contentFit="cover" /> : <Icon name="book" size={30} color={Brand.blue} />}
      </View>
      <View style={styles.courseInfo}>
        <Text style={styles.courseTitle} numberOfLines={2}>
          {c.title}
        </Text>
        {c.lessons != null ? (
          <View style={styles.lessons}>
            <Icon name="layers" size={15} color={Brand.muted} />
            <Text style={styles.muted}>{`${c.lessons} ${c.lessons === 1 ? 'lesson' : 'lessons'}`}</Text>
          </View>
        ) : null}
      </View>
    </>
  );
  if (!href) {
    return (
      <View style={styles.course} accessible accessibilityLabel={c.title}>
        {body}
      </View>
    );
  }
  return (
    <Pressable style={styles.course} onPress={() => router.push(href)} accessibilityRole="link" accessibilityLabel={c.title}>
      {body}
    </Pressable>
  );
}

/** The course cards, two to a row on a wide screen. */
export function CourseTiles({ t, courses, wide }: { t: TeacherPage; courses: readonly TeacherCourse[]; wide: boolean }) {
  return (
    <View style={[styles.courses, wide && styles.coursesWide]}>
      {courses.map((c) => (
        <View key={c.title} style={wide ? styles.courseCell : undefined}>
          <CourseTile t={t} c={c} />
        </View>
      ))}
    </View>
  );
}

/** The About card: who the teacher is, their topics, what's coming up and their courses. */
export function AboutCard({ t, wide, open, ...register }: { t: TeacherPage; wide: boolean; open: (tab: string) => void } & RegisterProps) {
  const upcoming = t.upcoming ?? [];
  return (
    <View style={[styles.card, styles.gapLarge]}>
      <View style={styles.gap}>
        <Text style={styles.cardTitle} accessibilityRole="header">{`About ${firstName(t.name)}`}</Text>
        {t.about.map((p) => (
          <Text key={p} style={styles.body}>
            {p}
          </Text>
        ))}
        <TopicChips tags={t.tags} />
      </View>
      {upcoming.length > 0 ? (
        <View style={styles.gap}>
          <SectionTitle title="Upcoming sessions" onViewAll={() => open('Live Classes')} />
          <UpcomingRows items={upcoming.slice(0, OVERVIEW_ITEMS)} wide={wide} {...register} />
        </View>
      ) : null}
      {t.courses.length > 0 ? (
        <View style={styles.gap}>
          <SectionTitle title="Courses" onViewAll={() => open('Courses')} />
          <CourseTiles t={t} courses={t.courses.slice(0, OVERVIEW_ITEMS)} wide={wide} />
        </View>
      ) : null}
    </View>
  );
}

function initials(name: string): string {
  return name
    .split(/[\s.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

export function Stars({ n, size = 18 }: { n: number; size?: number }) {
  return (
    <Text style={[styles.stars, { fontSize: size }]} accessibilityLabel={`${n} out of ${MAX_STARS} stars`}>
      {'★'.repeat(Math.round(n))}
    </Text>
  );
}

export function ReviewItem({ r, i }: { r: TeacherReview; i: number }) {
  const tint = AVATAR_TINTS[i % AVATAR_TINTS.length];
  return (
    <View style={styles.review}>
      <View style={[styles.initials, { backgroundColor: tint.bg }]}>
        <Text aria-hidden style={[styles.initialsText, { color: tint.fg }]}>{initials(r.name)}</Text>
      </View>
      <View style={styles.flex}>
        <Text style={styles.reviewName}>{r.name}</Text>
        {r.where ? <Text style={styles.muted}>{r.where}</Text> : null}
        <Stars n={r.stars ?? MAX_STARS} size={15} />
        <Text style={styles.body}>{`“${r.text}”`}</Text>
      </View>
    </View>
  );
}

/** "Student reviews": the rating out of 5 and the latest two reviews. */
export function ReviewsStrip({ t, wide }: { t: TeacherPage; wide: boolean }) {
  return (
    <View style={[styles.card, wide && styles.reviewsWide]}>
      <View style={[styles.gapSmall, wide && styles.reviewsHead]}>
        <Text style={styles.cardTitle} accessibilityRole="header">
          Student reviews
        </Text>
        <View style={styles.ratingRow}>
          <Stars n={t.rating} size={19} />
          <Text style={styles.ratingText}>
            <Text style={styles.ratingValue}>{`${t.rating.toFixed(1)} / 5`}</Text>
            {`  ·  ${t.reviewCount.toLocaleString('en-US')} ${t.reviewCount === 1 ? 'review' : 'reviews'}`}
          </Text>
        </View>
      </View>
      {t.reviews.slice(0, OVERVIEW_ITEMS).map((r, i) => (
        <View key={`${r.name}-${i}`} style={[wide && styles.reviewCell, wide && styles.reviewRule]}>
          <ReviewItem r={r} i={i} />
        </View>
      ))}
    </View>
  );
}

export const styles = StyleSheet.create({
  flex: { flex: 1 },
  fill: { width: '100%', height: '100%' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  card: { gap: 14, padding: 22, borderRadius: 16, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.line, ...CARD_SHADOW },
  gap: { gap: 12 },
  gapSmall: { gap: 6 },
  gapLarge: { gap: 22 },
  cardTitle: { fontSize: 25, fontWeight: '800', color: Brand.ink, letterSpacing: -0.4 },
  sectionTitle: { fontSize: 21, fontWeight: '800', color: Brand.ink, letterSpacing: -0.3 },
  viewAll: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36 },
  link: { fontSize: 14, fontWeight: '700', color: Brand.blue },
  body: { fontSize: 15, lineHeight: 22, color: Brand.body },
  muted: { fontSize: 13, color: Brand.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: Brand.canvas },
  chipText: { fontSize: 14, fontWeight: '600', color: Brand.ink },
  rows: { borderRadius: 12, borderWidth: 1, borderColor: Brand.line, overflow: 'hidden' },
  session: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 14, paddingVertical: 7 },
  sessionNarrow: { flexDirection: 'column', alignItems: 'stretch', paddingVertical: 12 },
  sessionLine: { borderTopWidth: 1, borderTopColor: Brand.line },
  sessionLead: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  dateBadge: { width: 54, alignItems: 'center', paddingVertical: 4, borderRadius: 8, backgroundColor: Brand.canvas },
  dateMonth: { fontSize: 11, fontWeight: '700', color: Brand.blue },
  dateDay: { fontSize: 19, fontWeight: '800', color: Brand.ink, lineHeight: 23 },
  divider: { width: 1, alignSelf: 'stretch', marginVertical: 6, backgroundColor: Brand.line },
  sessionTitle: { fontSize: 17, fontWeight: '700', color: Brand.ink },
  sessionEnd: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 32 },
  price: { fontSize: 17, fontWeight: '800', color: Brand.ink },
  free: { color: Brand.green },
  register: { minWidth: 98, minHeight: 34, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 7, borderWidth: 1.5, borderColor: Brand.blue, backgroundColor: Brand.surface },
  registerDone: { borderColor: Brand.line, backgroundColor: Brand.canvas },
  registerText: { fontSize: 14, fontWeight: '700', color: Brand.blue },
  courses: { gap: 14 },
  coursesWide: { flexDirection: 'row', flexWrap: 'wrap' },
  courseCell: { flexBasis: '45%', flexGrow: 1 },
  course: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 5, borderRadius: 12, borderWidth: 1, borderColor: Brand.line, backgroundColor: Brand.surface },
  courseThumb: { width: 166, maxWidth: '45%', aspectRatio: 1.95, borderRadius: 8, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  courseInfo: { flex: 1, gap: 8 },
  courseTitle: { fontSize: 17, fontWeight: '700', color: Brand.ink },
  lessons: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stars: { color: Brand.amber, letterSpacing: 1 },
  ratingRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  ratingText: { fontSize: 14, color: Brand.body },
  ratingValue: { fontSize: 16, fontWeight: '800', color: Brand.ink },
  reviewsWide: { flexDirection: 'row', alignItems: 'center', gap: 0, paddingVertical: 14 },
  reviewsHead: { width: 330, paddingRight: 20 },
  reviewCell: { flex: 1, paddingHorizontal: 40 },
  reviewRule: { borderLeftWidth: 1, borderLeftColor: Brand.line },
  review: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  initials: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  initialsText: { fontSize: 15, fontWeight: '800' },
  reviewName: { fontSize: 15, fontWeight: '700', color: Brand.ink },
});
