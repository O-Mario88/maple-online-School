/**
 * The teacher page's tabs other than Overview (Edwin's mockup, 18 Dec 2026, names them with their counts): each
 * opens its list in full, drawn with the Overview's pieces (TeacherOverview.tsx).
 */
import { Image } from '@/components/picture';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { formatMoney } from '@/lib/finance/fees';

import { Brand } from '../palette';
import { CourseTiles, firstName, ReviewItem, SectionTitle, Stars, styles as shared, TopicChips, UpcomingRows } from './TeacherOverview';
import type { TeacherPage, UpcomingSession } from './types';
import { Maple } from '@/constants/maple';

export type Section = 'overview' | 'live' | 'tutoring' | 'courses' | 'reviews' | 'achievements' | 'about' | 'shorts';

// Tabs carry their counts ("Courses (4)"), so each is matched by the words it starts with.
const TAB_SECTION: readonly (readonly [string, Section])[] = [
  ['Live Classes', 'live'],
  ['Tutoring', 'tutoring'],
  ['Courses', 'courses'],
  ['Subjects', 'courses'],
  ['Reviews', 'reviews'],
  ['Achievements', 'achievements'],
  ['About', 'about'],
  ['Maple Shorts', 'shorts'],
];

export function sectionFor(label: string): Section {
  return TAB_SECTION.find(([prefix]) => label.startsWith(prefix))?.[1] ?? 'overview';
}

/** A tab's words and its count: "Reviews (128)" → ["Reviews", "128"]. */
export function tabParts(label: string): [string, string | undefined] {
  const m = /^(.*) \(([^)]+)\)$/.exec(label);
  return m ? [m[1], m[2]] : [label, undefined];
}

interface PanelProps {
  t: TeacherPage;
  wide: boolean;
  registered: readonly string[];
  onRegister: (u: UpcomingSession) => void;
}

function Empty({ text }: { text: string }) {
  return <Text style={shared.muted}>{text}</Text>;
}

/** The open tab's list in full. */
export function TabPanel({ section, ...p }: PanelProps & { section: Exclude<Section, 'overview'> }) {
  const { t, wide } = p;
  switch (section) {
    case 'live':
      return (
        <View style={shared.card}>
          <SectionTitle title="Upcoming sessions" big />
          {(t.upcoming ?? []).length > 0 ? <UpcomingRows items={t.upcoming ?? []} wide={wide} registered={p.registered} onRegister={p.onRegister} /> : <Empty text="Nothing is scheduled yet." />}
        </View>
      );
    case 'tutoring':
      return (
        <View style={shared.card}>
          <SectionTitle title="Tutoring" big />
          {t.booking.modes.map((m) => (
            <View key={m.key} style={[shared.between, styles.mode]}>
              <View style={shared.flex}>
                <Text style={shared.sessionTitle}>{m.label}</Text>
                <Text style={shared.muted}>{`${m.title} · ${m.minutes} minutes`}</Text>
              </View>
              <Text style={shared.price}>{formatMoney(m.priceUGX, 'UGX')}</Text>
            </View>
          ))}
          <Text style={shared.muted}>{wide ? 'Pick a day and time under Book tutoring.' : 'Pick a day and time under Book tutoring below.'}</Text>
        </View>
      );
    case 'courses':
      return (
        <View style={shared.card}>
          <SectionTitle title="Courses" big />
          <CourseTiles t={t} courses={t.courses} wide={wide} />
        </View>
      );
    case 'reviews':
      return (
        <View style={shared.card}>
          <SectionTitle title="Student reviews" big />
          <View style={shared.ratingRow}>
            <Stars n={t.rating} size={22} />
            <Text style={shared.ratingText}>
              <Text style={shared.ratingValue}>{`${t.rating.toFixed(1)} / 5`}</Text>
              {`  ·  ${t.reviewCount.toLocaleString('en-US')} ${t.reviewCount === 1 ? 'review' : 'reviews'}`}
            </Text>
          </View>
          {t.reviews.map((r, i) => (
            <View key={`${r.name}-${i}`} style={[styles.reviewRow, i > 0 && shared.sessionLine]}>
              <ReviewItem r={r} i={i} />
            </View>
          ))}
        </View>
      );
    case 'achievements':
      return (
        <View style={shared.card}>
          <SectionTitle title="Achievements" big />
          {t.credentials.map((c) => (
            <View key={c.title} style={styles.credential}>
              <View style={styles.credentialIcon}>
                <Icon name={c.icon} size={20} color={Brand.blue} />
              </View>
              <View style={shared.flex}>
                <Text style={shared.sessionTitle}>{c.title}</Text>
                <Text style={shared.muted}>{c.detail}</Text>
              </View>
            </View>
          ))}
        </View>
      );
    case 'about':
      return (
        <View style={shared.card}>
          <SectionTitle title={`About ${firstName(t.name)}`} big />
          {t.about.map((para) => (
            <Text key={para} style={shared.body}>
              {para}
            </Text>
          ))}
          <TopicChips tags={t.tags} />
          {t.highlights.map((h) => (
            <View key={h} style={styles.credential}>
              <Icon name="check" size={18} color={Brand.blue} />
              <Text style={shared.body}>{h}</Text>
            </View>
          ))}
        </View>
      );
    case 'shorts':
      return <ShortsRow t={t} />;
  }
}

/** Free Maple Shorts by this teacher; each opens in the Shorts feed. */
function ShortsRow({ t }: { t: TeacherPage }) {
  return (
    <View style={shared.card}>
      <SectionTitle title="Maple Shorts" big onViewAll={() => router.push('/shorts')} />
      <View style={styles.shorts}>
        {t.shorts.map((s) => (
          <Pressable key={s.id} style={[styles.short, { backgroundColor: s.tint }]} onPress={() => router.push(`/shorts?id=${s.id}`)} accessibilityRole="link" accessibilityLabel={`${s.lead} ${s.highlight} ${s.tail}, free short`}>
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

const styles = StyleSheet.create({
  mode: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Brand.line },
  reviewRow: { paddingTop: 16 },
  credential: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  credentialIcon: { width: 44, height: 44, borderRadius: 10, backgroundColor: Brand.blueSoft, alignItems: 'center', justifyContent: 'center' },
  shorts: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  short: { width: 150, aspectRatio: 9 / 15, borderRadius: 12, padding: 10, justifyContent: 'flex-end', gap: 2, overflow: 'hidden' },
  shortText: { fontSize: 15, fontWeight: '900', color: Brand.surface, alignSelf: 'flex-start' },
  shortHighlight: { color: Brand.ink, backgroundColor: Maple.warning, paddingHorizontal: 3 },
  shortViews: { fontSize: 11, fontWeight: '600', color: Brand.surface, marginTop: 6 },
});
