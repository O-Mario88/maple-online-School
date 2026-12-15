import { Image } from '@/components/picture';
import { type Href, router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { formatMoney } from '@/lib/finance/fees';
import { isServed } from '@/lib/served';

import { Brand } from '../palette';
import type { TeacherCourse, TeacherPage } from './types';
import { Maple } from '@/constants/maple';
import { Overlay } from '@/constants/palette';

type Storefront = TeacherPage;

const HIGHLIGHT = Maple.warning;
const MAX_STARS = 5;

function SectionHead({ title, link, onPress }: { title: string; link?: string; onPress?: () => void }) {
  return (
    <View style={styles.between}>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {link && onPress ? (
        <Pressable onPress={onPress} accessibilityRole="link">
          <Text style={styles.link}>{`${link} →`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** "About me" with the teaching highlights. */
export function AboutCard({ t, wide }: { t: Storefront; wide: boolean }) {
  return (
    <View style={styles.card}>
      <SectionHead title="About Me" />
      {t.about.map((p) => (
        <Text key={p} style={styles.body}>
          {p}
        </Text>
      ))}
      <View style={styles.highlights}>
        {t.highlights.map((h) => (
          <View key={h} style={[styles.highlight, wide && styles.highlightWide]}>
            <Icon name="check" size={16} color={Brand.blue} />
            <Text style={styles.body}>{h}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Credentials Maple has checked. */
export function CredentialsCard({ t }: { t: Storefront }) {
  return (
    <View style={styles.card}>
      <SectionHead title="Verified Credentials" />
      {t.credentials.map((c) => (
        <View key={c.title} style={styles.row}>
          <View style={styles.rowIcon}>
            <Icon name={c.icon} size={20} color={Brand.blue} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.strong}>{c.title}</Text>
            <Text style={styles.muted}>{c.detail}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** Where a course card opens: its own page when a build serves it (the sample opens its one course page). */
function courseHref(t: Storefront, c: TeacherCourse) {
  const href = c.href ?? (t.courseSlug ? (`/courses/${t.courseSlug}` as const) : undefined);
  return href && isServed(href) ? href : undefined;
}

function CourseInfo({ c }: { c: TeacherCourse }) {
  return (
    <>
      <View style={[styles.courseThumb, { backgroundColor: c.tint ?? Brand.blue }]}>
        {c.photo ? (
          <Image decorative source={c.photo} style={styles.fill} contentFit="cover" />
        ) : (
          <>
            <Icon name="chart" size={30} color={Overlay.whiteA85} />
            {c.badge ? <Text style={styles.courseBadge}>{c.badge}</Text> : null}
          </>
        )}
      </View>
      <View style={styles.courseInfo}>
        <Text style={styles.strong} numberOfLines={2}>
          {c.title}
        </Text>
        <Text style={styles.muted}>{c.meta}</Text>
        {c.rating != null && c.reviews ? <Text style={styles.body}>{`★ ${c.rating} (${c.reviews})`}</Text> : null}
        {c.lessons != null && c.hours != null ? (
          <Text style={styles.muted}>{`${c.lessons} lessons · ${c.hours} hours`}</Text>
        ) : (
          <Text style={styles.strong}>{formatMoney(c.priceUGX, 'UGX')}</Text>
        )}
      </View>
    </>
  );
}

/** A course card; it opens the course's page only where a build serves one. */
function CourseCard({ c, href }: { c: TeacherCourse; href: Href | undefined }) {
  const label = `${c.title}, ${formatMoney(c.priceUGX, 'UGX')}`;
  if (!href) {
    return (
      <View style={styles.course} accessible accessibilityLabel={label}>
        <CourseInfo c={c} />
      </View>
    );
  }
  return (
    <Pressable style={styles.course} onPress={() => router.push(href)} accessibilityRole="link" accessibilityLabel={label}>
      <CourseInfo c={c} />
    </Pressable>
  );
}

/** The teacher's published courses. */
export function CoursesRow({ t }: { t: Storefront }) {
  return (
    <View style={styles.section}>
      <SectionHead title="Popular Subjects" link="View all subjects" onPress={() => router.push('/explore')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hRow}>
        {t.courses.map((c) => (
          <CourseCard key={c.title} c={c} href={courseHref(t, c)} />
        ))}
      </ScrollView>
    </View>
  );
}

/** Free Maple Shorts by this teacher; each opens in the Shorts feed. */
export function ShortsRow({ t }: { t: Storefront }) {
  return (
    <View style={styles.section}>
      <SectionHead title="Latest Maple Shorts" link="View all" onPress={() => router.push('/shorts')} />
      <View style={styles.shorts}>
        {t.shorts.map((s) => (
          <Pressable key={s.id} style={[styles.short, { backgroundColor: s.tint }, s.photo ? styles.shortPhoto : null]} onPress={() => router.push(`/shorts?id=${s.id}`)} accessibilityRole="link" accessibilityLabel={`${s.lead} ${s.highlight} ${s.tail}, free short`}>
            {s.photo ? (
              <Image decorative source={s.photo} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <>
                <Text style={styles.shortText}>{s.lead}</Text>
                <Text style={[styles.shortText, styles.shortHighlight]}>{s.highlight}</Text>
                <Text style={styles.shortText}>{s.tail}</Text>
                <Text style={styles.shortViews}>{`▷ ${s.views}`}</Text>
              </>
            )}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** What students say. */
export function ReviewsRow({ t }: { t: Storefront }) {
  return (
    <View style={styles.section}>
      <Text style={styles.title} accessibilityRole="header">
        {'★ What Students Say  '}
        <Text style={styles.muted}>{`${t.rating.toFixed(1)} out of 5 · based on ${t.reviewCount.toLocaleString('en-US')} ${t.reviewCount === 1 ? 'review' : 'reviews'}`}</Text>
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hRow}>
        {t.reviews.map((r, i) => (
          <View key={`${r.name}-${i}`} style={styles.review}>
            <Text style={styles.strong}>{r.name}</Text>
            {r.where ? <Text style={styles.muted}>{r.where}</Text> : null}
            <Text style={styles.body}>
              <Text style={styles.stars} accessibilityLabel={`${r.stars ?? MAX_STARS} out of ${MAX_STARS} stars`}>{`${'★'.repeat(r.stars ?? MAX_STARS)} `}</Text>
              {r.text}
            </Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fill: { width: '100%', height: '100%' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  card: { gap: 12, padding: 20, borderRadius: 16, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.line },
  section: { gap: 12 },
  title: { fontSize: 19, fontWeight: '700', color: Brand.ink },
  link: { fontSize: 13, fontWeight: '600', color: Brand.blue },
  body: { fontSize: 14, lineHeight: 21, color: Brand.body, flexShrink: 1 },
  muted: { fontSize: 12, color: Brand.muted, fontWeight: '400' },
  strong: { fontSize: 14, fontWeight: '700', color: Brand.ink },
  highlights: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, columnGap: 16 },
  highlight: { flexDirection: 'row', alignItems: 'center', gap: 8, width: '100%' },
  highlightWide: { width: '46%' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowIcon: { width: 42, height: 42, borderRadius: 10, backgroundColor: Brand.blueSoft, alignItems: 'center', justifyContent: 'center' },
  hRow: { gap: 14 },
  course: { width: 250, borderRadius: 14, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.line, overflow: 'hidden' },
  courseThumb: { height: 110, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  courseBadge: { position: 'absolute', top: 10, left: 10, fontSize: 11, fontWeight: '800', color: Brand.ink, backgroundColor: HIGHLIGHT, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  courseInfo: { gap: 3, padding: 12 },
  shorts: { flexDirection: 'row', gap: 10 },
  short: { flex: 1, aspectRatio: 9 / 15, maxWidth: 140, borderRadius: 12, padding: 10, justifyContent: 'flex-end', gap: 2, overflow: 'hidden' },
  shortPhoto: { padding: 0 },
  shortText: { fontSize: 15, fontWeight: '900', color: Brand.surface, alignSelf: 'flex-start' },
  shortHighlight: { color: Brand.ink, backgroundColor: HIGHLIGHT, paddingHorizontal: 3 },
  shortViews: { fontSize: 11, fontWeight: '600', color: Brand.surface, marginTop: 6 },
  review: { width: 300, gap: 4, padding: 16, borderRadius: 14, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.line },
  stars: { color: Brand.amber },
});
