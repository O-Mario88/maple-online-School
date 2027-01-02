import { Image } from '@/components/picture';
import { pageContentWidth } from '@/lib/layout';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { DomainChip, SkillChip } from '@/features/learner/cbc/CbcParts';
import { Button, EmptyState, Loading, Screen, useContentWidth, useShell, usePageTitle } from '@/components/ui';
import { Bar } from '@/features/learner/dashboard/DashParts';
import { WhereSubjectLeads } from '@/features/learner/careers/CareerLinks';
import { BadgesCard, type Course, LessonRow, ModuleCard, ProgressCard, ResourcesCard, SquadCard } from '@/features/learner/course/CourseParts';
import { NotOpenError, useJoinCourseSquad, useLearnerCourse, useTeacherCourse } from '@/features/learner/course/course-api';
import { courseFromApi, lessonHref, moduleOf, progressText } from '@/features/learner/course/course-data';
import { subjectHrefFor } from '@/features/learner/subjects/subject-nav';
import { RefScale } from '@/features/public/home/RefScale';
import { API_URL } from '@/lib/api/client';
import { toast } from '@/lib/toast';
import { domainOf } from '@/lib/cbc';
import { mockData } from '@/lib/mock';
import { Maple } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';
import { Switch } from '@/components/ui/switch';
import { PAGE_TITLE } from '@/lib/fonts/type';

const INK = Maple.navy;
const BODY = Maple.body;
const BLUE = Maple.blue;
const TABS = ['Modules', 'Overview', 'Resources', 'Discussion', 'Study Squad'] as const;
/** The course reference's page width (x 18–1164 at 1536 wide); the desktop layout uses its pixels. */
const COURSE_REF_WIDTH = 1146;
const SAMPLE_HERO_LABEL = 'A smiling learner with fraction doodles';
/** The sample's picture is described; a real course's picture is whatever Maple stored for its subject. */
const heroLabel = (c: Course, live?: Live) => (live ? `A picture for ${c.subject}` : SAMPLE_HERO_LABEL);

/**
 * A real build's course: the module open, the lesson to continue, the files, the squad and the badges
 * come from the API; joining the squad calls it. The sample's offline downloads (Premium, not built
 * yet) and career links (they read the sample Career Compass) stay hidden until Maple has them.
 */
interface Live {
  open: number;
  next: number | null;
  /** The teacher's published course it is; none for a class. */
  course?: number;
  onOpen: (n: number) => void;
  onJoin: () => void;
}

function back() {
  if (router.canGoBack()) router.back();
  else router.push('/learn/subjects');
}

function useCourseState(c: Course) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Modules');
  const [open, setOpen] = useState(2);
  const [saved, setSaved] = useState<readonly number[]>([]);
  const [offline, setOffline] = useState(true);
  const [joined, setJoined] = useState(false);
  const toggle = (n: number) => setSaved((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n]));
  const saveAll = () => setSaved(c.modules.filter((m) => m.progress < 1).map((m) => m.n));
  return { tab, setTab, open, setOpen, saved, toggle, saveAll, offline, setOffline, joined, setJoined };
}
type State = ReturnType<typeof useCourseState>;

function Heading({ c, phone = false }: { c: Course; phone?: boolean }) {
  const titleType = usePageTitle();
  return (
    <>
      <Pressable style={styles.back} onPress={back} accessibilityRole="link">
        <Icon name="chevronLeft" size={14} color={BLUE} />
        <Text style={styles.backText}>Back to Subjects</Text>
      </Pressable>
      <View style={styles.chips}>
        <Image decorative source={c.subjectIcon} style={styles.subjIcon} />
        <Pressable onPress={() => router.push(subjectHrefFor(c.subject))} accessibilityRole="link" accessibilityLabel={`Open ${c.subject} subject resources`}>
          <Text style={styles.subj}>{`${c.subject} →`}</Text>
        </Pressable>
        <Text style={styles.level}>{c.level}</Text>
      </View>
      <Text style={[styles.title, phone && styles.titleP, titleType]} {...PAGE_TITLE}>
        {c.title}
      </Text>
    </>
  );
}

function Stats({ c, phone = false }: { c: Course; phone?: boolean }) {
  return (
    <View style={[styles.stats, phone && styles.statsP]}>
      {c.stats.slice(0, phone ? 3 : 4).map((s) => (
        <View key={s.label} style={styles.stat}>
          <Image decorative source={s.icon} style={phone ? styles.statIconP : styles.statIcon} />
          <View>
            <Text style={[styles.statValue, phone && styles.statValueP]}>{s.value}</Text>
            <Text style={styles.statLabel}>{s.label}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function ContinueButton({ style, live }: { style?: object; live?: Live }) {
  if (live && live.next === null) return null;
  const open = () => router.push(lessonHref(live?.next, live?.course));
  return (
    <Pressable style={[styles.continue, style]} accessibilityRole="button" onPress={open}>
      <Text style={styles.continueText}>Continue Lesson</Text>
      <Icon name="arrowRight" size={18} color={Maple.surface} />
    </Pressable>
  );
}

function Tabs({ s, phone = false }: { s: State; phone?: boolean }) {
  const tabs = TABS.slice(0, phone ? 4 : 5);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.tabs, phone && styles.tabsP]} role="tablist" accessibilityLabel="Course">
      {tabs.map((t) => {
        const on = t === s.tab;
        return (
          <Pressable key={t} style={styles.tab} onPress={() => s.setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <Text style={[styles.tabText, phone && styles.tabTextP, on && styles.tabOn]}>{t}</Text>
            {on ? <View style={styles.tabLine} /> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function ModuleList({ c, s, phone = false, live }: { c: Course; s: State; phone?: boolean; live?: Live }) {
  const open = live ? live.open : s.open;
  return (
    <View style={styles.modules}>
      {c.modules.map((m) => (
        <ModuleCard
          key={m.n}
          m={m}
          on={m.n === open}
          saved={s.saved.includes(m.n)}
          onPress={() => (live ? live.onOpen(m.n) : s.setOpen(m.n))}
          onSave={live ? undefined : () => s.toggle(m.n)}
          phone={phone}
        />
      ))}
    </View>
  );
}

function Desktop({ c, s, live }: { c: Course; s: State; live?: Live }) {
  const cur = c.current;
  return (
    <View style={styles.canvas}>
      <View style={styles.hero}>
        {c.hero ? <Image source={c.hero} style={styles.heroPhoto} contentFit="fill" accessibilityLabel={heroLabel(c, live)} /> : null}
        <View style={styles.heroCopy}>
          <Heading c={c} />
          {c.sub ? <Text style={styles.sub}>{c.sub}</Text> : null}
          <View style={styles.barRow}>
            <View style={styles.barWrap}>
              <Bar value={c.progress} color={BLUE} track={Maple.blueSelected} height={8} />
            </View>
            <Text style={styles.pct}>{progressText(c)}</Text>
          </View>
          <Stats c={c} />
        </View>
        <View style={styles.contBox}>
          <ContinueButton style={styles.contDesk} live={live} />
        </View>
      </View>
      <View style={styles.tabsRow}>
        <Tabs s={s} />
        {live ? null : (
          <Pressable style={styles.dlAll} onPress={s.saveAll} accessibilityRole="button">
            <Icon name="download" size={18} color={BLUE} />
            <Text style={styles.dlAllText}>Download All Modules</Text>
          </Pressable>
        )}
      </View>
      <View style={styles.colModules}>
        <ModuleList c={c} s={s} live={live} />
      </View>
      <View style={styles.colMid}>
        <View style={styles.modCard}>
          <View style={styles.modHead}>
            <View style={styles.flex}>
              <Text style={styles.modTitle}>{cur.title}</Text>
              {cur.sub ? <Text style={styles.modSub}>{cur.sub}</Text> : null}
              <View style={styles.outcomes}>
                {cur.outcomes.length > 0 ? <Text style={styles.outTitle}>Learning outcomes</Text> : null}
                {cur.outcomes.map((o) => (
                  <View key={o} style={styles.outRow}>
                    <DomainChip domain={domainOf(o)} />
                    <Text style={styles.outText}>{o}</Text>
                  </View>
                ))}
                {cur.skills.length > 0 ? (
                  <View style={styles.outRow}>
                    {cur.skills.map((k) => (
                      <SkillChip key={k} skill={k} />
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
            {live ? null : (
              <View style={styles.offline}>
                <Switch value={s.offline} onValueChange={s.setOffline} trackColor={{ true: BLUE, false: Maple.borderStrong }} thumbColor={Maple.surface} accessibilityLabel="Download for offline use" />
                <View>
                  <Text style={styles.offlineText}>Download for offline use</Text>
                  <Text style={styles.offlineSize}>{cur.size}</Text>
                </View>
              </View>
            )}
          </View>
          <View style={styles.lessons}>
            {cur.lessons.length === 0 ? <Text style={styles.noLessons}>No lessons on this topic yet.</Text> : null}
            {cur.lessons.map((l) => (
              <LessonRow key={l.id ?? l.title} l={l} />
            ))}
          </View>
        </View>
        <ResourcesCard c={c} />
      </View>
      <View style={styles.colSide}>
        <ProgressCard c={c} />
        <LiveSquad c={c} s={s} live={live} />
        <BadgesCard c={c} />
        {live ? null : (
          <View style={styles.careers}>
            <WhereSubjectLeads subject={c.subject} />
          </View>
        )}
      </View>
    </View>
  );
}

/** The squad card: a real build joins through the API and opens the squad once the learner is in it. */
function LiveSquad({ c, s, live }: { c: Course; s: State; live?: Live }) {
  if (!live) return <SquadCard c={c} joined={s.joined} onJoin={() => s.setJoined((j) => !j)} />;
  const slug = c.squad?.slug;
  const joined = c.squad?.joined === true;
  const open = slug && joined ? () => router.push({ pathname: '/learn/squads/[id]', params: { id: slug } }) : undefined;
  return <SquadCard c={c} joined={joined} onJoin={joined && open ? open : live.onJoin} onOpen={open} />;
}

function Phone({ c, s, live }: { c: Course; s: State; live?: Live }) {
  const insets = useSafeAreaInsets();
  return (
    <PageScroll style={styles.phoneBg} contentContainerStyle={[styles.phone, { paddingTop: insets.top + 12 }]}>
      <Heading c={c} phone />
      {c.heroPhone ? <Image source={c.heroPhone} style={styles.heroP} contentFit="cover" accessibilityLabel={heroLabel(c, live)} /> : null}
      <View style={styles.barRow}>
        <View style={styles.flex}>
          <Bar value={c.progress} color={BLUE} track={Maple.blueSelected} height={8} />
        </View>
        <Text style={styles.pctP}>{progressText(c)}</Text>
      </View>
      <Stats c={c} phone />
      <ContinueButton style={styles.contP} live={live} />
      <Tabs s={s} phone />
      <ModuleList c={c} s={s} phone live={live} />
      {live ? null : (
        <View style={styles.careers}>
          <WhereSubjectLeads subject={c.subject} />
        </View>
      )}
    </PageScroll>
  );
}

/** A real build: the class (?id=, else the one studied last) as a course of its curriculum topics. */
function LiveCourse({ id, lesson }: { id?: string; lesson?: number }) {
  const classId = id && /^\d+$/.test(id) ? Number(id) : null;
  const course = useLearnerCourse(classId);
  const join = useJoinCourseSquad();
  const [open, setOpen] = useState<number | undefined>(undefined);
  const c = useMemo(() => (course.data ? courseFromApi(course.data, API_URL, open ?? moduleOf(course.data, lesson)) : null), [course.data, open, lesson]);
  const courseId = course.data?.id;
  const live = useMemo<Live | undefined>(
    () =>
      c && courseId !== undefined
        ? {
            open: c.open,
            next: c.next,
            onOpen: setOpen,
            onJoin: () => join.mutate(courseId, { onError: (e) => toast(e.message) }),
          }
        : undefined,
    [c, courseId, join],
  );
  if (c && live) return <CourseView c={c} live={live} />;
  return (
    <Screen back title="Course">
      {course.isError ? (
        <EmptyState icon="alert" title="Your course didn’t load" body={course.error.message} action={<Button label="Try again" variant="secondary" onPress={() => void course.refetch()} />} />
      ) : (
        <Loading label="Loading your course" />
      )}
    </Screen>
  );
}

/** A real build: a course a teacher published (?course=), with its files opening where the teacher keeps them. */
function LiveTeacherCourse({ course, lesson }: { course: number; lesson?: number }) {
  const found = useTeacherCourse(course);
  const [open, setOpen] = useState<number | undefined>(undefined);
  const c = useMemo(() => (found.data ? courseFromApi(found.data, API_URL, open ?? moduleOf(found.data, lesson), new Date(), course) : null), [found.data, open, course, lesson]);
  if (c) return <CourseView c={c} live={{ open: c.open, next: c.next, course, onOpen: setOpen, onJoin: () => undefined }} />;
  const closed = found.error instanceof NotOpenError;
  return (
    <Screen back title="Course">
      {found.isError ? (
        <EmptyState
          icon={closed ? 'lock' : 'alert'}
          title={closed ? 'This subject isn’t open to you' : 'This subject didn’t load'}
          body={found.error.message}
          action={closed ? <Button label="Back to Explore" variant="secondary" onPress={() => router.replace('/learn/explore')} /> : <Button label="Try again" variant="secondary" onPress={() => void found.refetch()} />}
        />
      ) : (
        <Loading label="Loading your course" />
      )}
    </Screen>
  );
}

/** Inventory 12: a course overview with the 3-tap module map, offline downloads, progress and the study squad. */
export default function CourseScreen() {
  const mock = useMemo(() => mockData(), []);
  const { id, course, lesson } = useLocalSearchParams<{ id?: string; course?: string; lesson?: string }>();
  // The lesson the learner is back from: its module is open.
  const from = typeof lesson === 'string' && /^\d+$/.test(lesson) ? Number(lesson) : undefined;
  const classId = typeof id === 'string' ? id : undefined;
  if (!mock && typeof course === 'string' && /^\d+$/.test(course)) return <LiveTeacherCourse key={course} course={Number(course)} lesson={from} />;
  // Keyed by the class, so another class opens on its own next lesson.
  if (!mock) return <LiveCourse key={classId ?? ''} id={classId} lesson={from} />;
  return <CourseView c={mock.learner.courseOverview} />;
}

function CourseView({ c, live }: { c: Course; live?: Live }) {
  const s = useCourseState(c);
  const { wide } = useShell();
  const width = useContentWidth();
  if (!wide) return <Phone c={c} s={s} live={live} />;
  return (
    <PageScroll style={styles.deskBg} contentContainerStyle={styles.deskWrap}>
      <RefScale width={pageContentWidth(width)} refWidth={COURSE_REF_WIDTH}>
        <Desktop c={c} s={s} live={live} />
      </RefScale>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  deskBg: { backgroundColor: Maple.canvas },
  deskWrap: { alignItems: 'center', paddingVertical: 16 },
  canvas: { width: COURSE_REF_WIDTH, height: 1320 },
  careers: { padding: 16, borderRadius: 13, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  hero: { position: 'absolute', left: 0, top: 0, width: COURSE_REF_WIDTH, height: 292, overflow: 'hidden', borderTopLeftRadius: 14, borderTopRightRadius: 14, backgroundColor: Maple.blueSoft },
  heroPhoto: { position: 'absolute', left: 598, top: 0, width: 546, height: 292 },
  heroCopy: { position: 'absolute', left: 36, top: 24, width: 560 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  backText: { fontSize: 12.5, color: BLUE },
  chips: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 },
  subjIcon: { width: 30, height: 30, borderRadius: 7 },
  subj: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 5, backgroundColor: Maple.blueSelected, fontSize: 13, color: INK, overflow: 'hidden' },
  level: { fontSize: 13, color: BODY },
  title: { marginTop: 10, fontSize: 38, fontWeight: '800', color: INK, letterSpacing: -1 },
  titleP: { marginTop: 8, fontSize: 24, letterSpacing: -0.5 },
  sub: { marginTop: 8, fontSize: 18, lineHeight: 25, color: Maple.body },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 16 },
  barWrap: { width: 420 },
  pct: { fontSize: 13, color: INK },
  pctP: { fontSize: 11, color: INK },
  stats: { flexDirection: 'row', gap: 22, marginTop: 18 },
  statsP: { justifyContent: 'space-between', gap: 8, marginTop: 4 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  statIcon: { width: 32, height: 32 },
  statIconP: { width: 30, height: 30 },
  statValue: { fontSize: 15, fontWeight: '700', color: INK },
  statValueP: { fontSize: 13 },
  statLabel: { fontSize: 10.5, color: BODY },
  contBox: { position: 'absolute', left: 848, top: 208, width: 272, height: 66, padding: 12, borderRadius: 10, backgroundColor: Maple.surface },
  continue: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: 6, backgroundColor: Maple.blue },
  contDesk: { flex: 1 },
  continueText: { fontSize: 15, fontWeight: '500', color: Maple.surface },
  contP: { marginTop: 4 },
  tabsRow: { position: 'absolute', left: 0, top: 292, width: COURSE_REF_WIDTH, height: 62, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: Maple.border, backgroundColor: Maple.surface },
  tabs: { gap: 26, paddingHorizontal: 16 },
  tabsP: { gap: 18, paddingHorizontal: 0 },
  tab: { paddingVertical: 14 },
  tabText: { fontSize: 14.5, color: Maple.body },
  tabTextP: { fontSize: 12.5 },
  tabOn: { color: BLUE, fontWeight: '600' },
  tabLine: { position: 'absolute', left: -6, right: -6, bottom: 0, height: 3, borderRadius: 2, backgroundColor: BLUE },
  dlAll: { width: 186, height: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 6, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
  dlAllText: { fontSize: 13, color: BLUE },
  colModules: { position: 'absolute', left: 14, top: 367, width: 314 },
  modules: { gap: 8 },
  colMid: { position: 'absolute', left: 338, top: 367, width: 521, gap: 12 },
  modCard: { padding: 16, borderRadius: 10, backgroundColor: Maple.surface },
  modHead: { flexDirection: 'row', gap: 12 },
  modTitle: { fontSize: 18.5, fontWeight: '700', color: INK },
  modSub: { marginTop: 8, fontSize: 11, lineHeight: 16, color: BODY },
  outcomes: { gap: 5, marginTop: 10 },
  outTitle: { fontSize: 11, fontWeight: '700', color: BLUE },
  outRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  outText: { flex: 1, fontSize: 11, color: INK },
  offline: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 24 },
  offlineText: { fontSize: 12, color: INK },
  offlineSize: { marginTop: 3, fontSize: 10.5, color: BODY },
  lessons: { gap: 8, marginTop: 14 },
  noLessons: { fontSize: 12, color: BODY },
  colSide: { position: 'absolute', left: 873, top: 367, width: 255, gap: 16 },
  phoneBg: { flex: 1, backgroundColor: Maple.canvas },
  phone: { gap: 12, padding: 16, paddingBottom: 110 },
  heroP: { width: '100%', aspectRatio: 462 / 202, borderRadius: 10 },
});
