/**
 * Video Lessons: every recorded lesson of the learner's classes, by list, subject, topic and words, with where they
 * stopped and how far they are. Edwin's layout of 2 Jan 2027 (VideoShelf); the learning path he had before is the
 * topic's own lessons, in lesson order.
 */
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { useShell } from '@/components/ui';
import { FilterGroup, FilterRow } from '@/components/ui/filter-column';
import { Maple } from '@/constants/maple';
import { ProgressRing } from '@/features/learner/exam/ExamNav';
import { L } from '@/features/learner/frame/LightFrame';
import { useAccess } from '@/lib/access/access-context';
import { paginate } from '@/lib/library/explore';
import { countOf } from '@/lib/plural';
import { toast } from '@/lib/toast';

import { useKept } from './kept';
import { ChalkThumb, ClearFilters, LessonMenu, LessonSearch, LessonStats, Picker, StatusChip } from './LessonParts';
import {
  clock,
  continueWatching,
  filterLessons,
  type LessonSort,
  lessonSorts,
  lessonStatus,
  type LessonTab,
  lessonTabs,
  type SavedList,
  subjectProgress,
  topicsOf,
  type VideoHub,
  type VideoLessonItem,
} from './videoLessons';
import { PER_PAGE, VideoShelf } from './VideoShelf';

/** "All levels" and one level: nothing to choose between. */
const MORE_THAN_ONE_LEVEL = 2;
/** The narrowest page where Continue Watching and the progress stand side by side. */
const BESIDE_MIN = 1040;
const SORT_WIDTH = 210;

/** Every subject's lessons. */
const EVERY = '';
const NOTHING_SAVED: readonly string[] = [];

const TABS: readonly { key: LessonTab; label: string; icon: 'play' | 'layers' | 'download' | 'bookmark' | 'check' }[] = [
  { key: 'all', label: 'All Lessons', icon: 'play' },
  { key: 'mine', label: 'My Subjects', icon: 'layers' },
  { key: 'downloaded', label: 'Downloaded', icon: 'download' },
  { key: 'later', label: 'Watch Later', icon: 'bookmark' },
  { key: 'completed', label: 'Completed', icon: 'check' },
];
const SORTS: readonly { value: LessonSort; label: string }[] = [
  { value: 'order', label: 'Lesson order' },
  { value: 'latest', label: 'Latest' },
  { value: 'popular', label: 'Most viewed' },
  { value: 'rating', label: 'Top rated' },
];
const WAIT_FOR_WIFI = 'Downloads wait for Wi-Fi. To use mobile data, turn off “Download lessons on Wi-Fi only” in Settings.';

/** Everything the page needs: the lists, filters, what is saved, and what the buttons do. */
export function useVideoLessons(hub: VideoHub, startSubject?: string) {
  const { lockFor } = useAccess();
  const [tab, setTab] = useKept<LessonTab>('lessons.tab', 'all');
  const [subject, setSubject] = useKept('lessons.subject', startSubject && hub.subjects.includes(startSubject) ? startSubject : hub.subjects.length === 1 ? hub.subjects[0] : EVERY);
  const [level, setLevel] = useKept('lessons.level', 'all');
  const [topic, setTopic] = useKept('lessons.topic', 'all');
  const [sort, setSort] = useKept<LessonSort>('lessons.sort', 'order');
  const [words, setWords] = useKept('lessons.words', '');
  const [downloaded, setDownloaded] = useState<readonly string[]>(hub.saved?.downloaded ?? NOTHING_SAVED);
  const [later, setLater] = useState<readonly string[]>(hub.saved?.later ?? NOTHING_SAVED);
  const sorts = lessonSorts(hub.lessons);
  const [page, setPage] = useKept('lessons.page', 1);
  // Saves show at once; a real hub keeps them through the API and puts one back that it couldn't keep.
  const toggle = (list: SavedList, xs: readonly string[], set: (f: (xs: readonly string[]) => readonly string[]) => void, on: string, off: string) => (l: VideoLessonItem) => {
    const has = xs.includes(l.id);
    const flip = (adding: boolean) => (cur: readonly string[]) => (adding ? (cur.includes(l.id) ? cur : [...cur, l.id]) : cur.filter((x) => x !== l.id));
    set(flip(!has));
    toast(has ? off : on);
    hub.keep?.save(l.id, list, !has).catch(() => {
      set(flip(has));
      toast("Couldn't save that. Please try again.");
    });
  };
  const flipDownload = toggle('downloaded', downloaded, setDownloaded, 'Downloaded for offline viewing.', 'Download removed.');
  // Any change of list, filter or words starts the lessons from their first page.
  const first =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      setPage(1);
      set(v);
    };
  const saved = { downloaded, later };
  const narrow = { level: level === 'all' ? undefined : level, sort, words, saved };
  const list = filterLessons(hub.lessons, { ...narrow, tab, subject, topic: topic === 'all' ? undefined : topic });
  const paged = paginate(list, page, PER_PAGE);
  const cont = continueWatching(hub.lessons, subject);
  const topics = subject === EVERY ? [] : topicsOf(hub.lessons, subject);
  return {
    tab,
    setTab: first(setTab),
    subject,
    pickSubject: first((v: string) => {
      setSubject(v);
      setTopic('all');
    }),
    level,
    setLevel: first(setLevel),
    topic,
    setTopic: first(setTopic),
    sort,
    setSort: first(setSort),
    words,
    setWords: first(setWords),
    /** Whether anything but the subject narrows the list. */
    narrowed: level !== 'all' || topic !== 'all' || words.trim() !== '',
    clear: () => {
      setPage(1);
      setLevel('all');
      setTopic('all');
      setWords('');
    },
    paged,
    setPage,
    cont,
    /** How many lessons a subject has, for "Lesson 3 of 12". */
    lessonsIn: (name: string) => hub.lessons.filter((l) => l.subject === name).length,
    progress: subjectProgress(hub.lessons, subject),
    /** The topic chosen and how many of its lessons are done; nothing while all topics are shown. */
    topicDone: topic === 'all' ? undefined : hub.lessons.filter((l) => l.subject === subject && l.topic === topic && lessonStatus(l) === 'done').length,
    /** The learner's lists, each with how many of its lessons the subject and filters leave. */
    tabs: TABS.filter((t) => lessonTabs(hub).includes(t.key)).map((t) => ({ ...t, count: filterLessons(hub.lessons, { ...narrow, tab: t.key, subject, topic: topic === 'all' ? undefined : topic }).length })),
    sortOptions: SORTS.filter((o) => sorts.includes(o.value)),
    /** Whether lessons can be saved or downloaded here. */
    saves: hub.saved !== null,
    quizzes: subject !== EVERY && hub.quiz && (!hub.quizPapers || hub.quizPapers[subject] !== undefined),
    /** Each subject with how many of its lessons the list and filters leave. */
    subjects: hub.subjects.map((name) => ({ name, count: filterLessons(hub.lessons, { ...narrow, tab, subject: name }).length })),
    levelOptions: [{ value: 'all', label: 'All levels' }, ...hub.levels],
    topics,
    locked: (l: VideoLessonItem) => lockFor('/learn/lesson', l.id) !== null,
    isLater: (l: VideoLessonItem) => later.includes(l.id),
    isDownloaded: (l: VideoLessonItem) => downloaded.includes(l.id),
    toggleLater: toggle('later', later, setLater, 'Saved to Watch Later.', 'Removed from Watch Later.'),
    toggleDownload: async (l: VideoLessonItem) => {
      if (!downloaded.includes(l.id) && hub.keep?.canDownload && !(await hub.keep.canDownload())) return toast(WAIT_FOR_WIFI);
      flipDownload(l);
    },
    open: (l: VideoLessonItem) => router.push(`/learn/lesson?id=${l.id}` as Href),
    restart: async (l: VideoLessonItem) => {
      toast(`Starting ${l.title} from the beginning.`);
      await hub.keep?.place(l.id, 0).catch(() => undefined);
      router.push(`/learn/lesson?id=${l.id}` as Href);
    },
    quiz: () => {
      const paper = hub.quizPapers?.[subject];
      router.push((paper ? `/learn/paper?id=${paper}` : '/learn/paper') as Href);
    },
  };
}
type V = ReturnType<typeof useVideoLessons>;

/** A lesson's ⋮ menu, where lessons can be saved or downloaded. */
function Menu({ v, l }: { v: V; l: VideoLessonItem }) {
  if (!v.saves) return null;
  return <LessonMenu l={l} later={v.isLater(l)} downloaded={v.isDownloaded(l)} onLater={() => v.toggleLater(l)} onDownload={() => v.toggleDownload(l)} />;
}

function Continue({ v, phone = false }: { v: V; phone?: boolean }) {
  const l = v.cont;
  if (!l) return null;
  const pct = Math.round((l.watched / l.seconds) * 100);
  return (
    <View style={[s.cont, phone && s.contP]}>
      <Pressable style={phone ? s.contThumbP : s.contThumb} onPress={() => v.open(l)} accessibilityRole="button" accessibilityHint={`Resumes ${l.title}`}>
        <ChalkThumb l={l} height={phone ? 170 : 146} big />
      </Pressable>
      <View style={s.flex}>
        <Text style={s.contKicker}>Continue Watching</Text>
        <Text style={s.contTitle}>{l.title}</Text>
        <Text style={s.contMeta}>{`${l.subject}  •  ${l.level}  •  Lesson ${l.n} of ${v.lessonsIn(l.subject)}`}</Text>
        <Text style={s.contTime}>{`${clock(l.watched)} / ${clock(l.seconds)}  (${pct}%)`}</Text>
        <View style={s.bar}>
          <View style={[s.barFill, { width: `${pct}%` }]} />
        </View>
        <View style={s.contStats}>
          <LessonStats l={l} />
        </View>
      </View>
      <View style={[s.contActions, phone && s.contActionsP]}>
        <View style={s.contTop}>
          <Pressable style={s.resume} onPress={() => v.open(l)} accessibilityRole="button">
            <Icon name="playFill" size={15} color={L.white} />
            <Text style={s.resumeText}>Resume Lesson</Text>
          </Pressable>
          <Menu v={v} l={l} />
        </View>
        <Pressable style={s.restart} onPress={() => v.restart(l)} accessibilityRole="button">
          <Icon name="restart" size={16} color={L.blue} />
          <Text style={s.restartText}>Restart Lesson</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** How far the learner is: a card beside Continue Watching or on a phone, one line across the page when it is alone. */
function Progress({ v, beside = false, line = false }: { v: V; beside?: boolean; line?: boolean }) {
  const p = v.progress;
  const title = <Text style={s.sideTitle}>{v.subject ? `Your Progress in ${v.subject}` : 'Your Progress'}</Text>;
  const ring = <ProgressRing value={p.pct / 100} size={line ? 60 : 96} stroke={line ? 8 : 11} color={L.green} track={Maple.blueSelected} labelSize={line ? 15 : 22} />;
  const counts = (
    <View style={line ? s.progAcross : s.progList}>
      <ProgLine icon="playFill" color={L.green} text={`${p.completed} ${p.completed === 1 ? 'lesson' : 'lessons'} completed`} />
      <ProgLine icon="play" color={L.blue} text={`${p.inProgress} in progress`} />
      <ProgLine icon="clock" color={L.muted} text={`${p.notStarted} not started`} />
    </View>
  );
  const quiz = v.quizzes ? (
    <Pressable style={[s.quiz, line && s.quizLine]} onPress={v.quiz} accessibilityRole="button">
      <Icon name="target" size={20} color={L.blue} />
      <Text style={s.quizText}>Take Topic Quiz</Text>
    </Pressable>
  ) : null;
  if (line) {
    return (
      <View style={[s.side, s.sideLine]}>
        {ring}
        <View style={s.lineWords}>
          {title}
          {counts}
        </View>
        {quiz}
      </View>
    );
  }
  return (
    <View style={[s.side, beside && s.sideBeside]}>
      {title}
      <View style={s.progRow}>
        {ring}
        {counts}
      </View>
      {quiz}
    </View>
  );
}

function ProgLine({ icon, color, text }: { icon: 'playFill' | 'play' | 'clock'; color: string; text: string }) {
  return (
    <View style={s.progLine}>
      <Icon name={icon} size={17} color={color} />
      <Text style={s.progText}>{text}</Text>
    </View>
  );
}

/** What the filters of the left column are: the learner's lists, the subjects with their topics, and the levels. */
function LessonFilters({ v }: { v: V }) {
  return (
    <>
      <FilterGroup title="My lessons">
        {v.tabs.map((t) => (
          <FilterRow key={t.key} label={t.label} icon={t.icon} count={t.count} on={v.tab === t.key} onPress={() => v.setTab(t.key)} />
        ))}
      </FilterGroup>
      <FilterGroup title="Subjects">
        {v.subjects.length > 1 ? <FilterRow label="All subjects" on={v.subject === EVERY} onPress={() => v.pickSubject(EVERY)} /> : null}
        {v.subjects.map((x) => (
          <View key={x.name}>
            <FilterRow label={x.name} count={x.count} on={v.subject === x.name} onPress={() => v.pickSubject(x.name)} />
            {v.subject === x.name ? v.topics.map((t) => <FilterRow key={t} label={t} nested on={v.topic === t} onPress={() => v.setTopic(v.topic === t ? 'all' : t)} />) : null}
          </View>
        ))}
      </FilterGroup>
      {v.levelOptions.length > MORE_THAN_ONE_LEVEL ? (
        <FilterGroup title="Level">
          {v.levelOptions.map((o) => (
            <FilterRow key={o.value} label={o.label} on={v.level === o.value} onPress={() => v.setLevel(o.value)} />
          ))}
        </FilterGroup>
      ) : null}
    </>
  );
}

const EMPTY: Readonly<Record<LessonTab, string>> = {
  all: 'No lessons match these filters.',
  mine: 'No lessons match these filters.',
  downloaded: 'Nothing downloaded yet. Use ⋮ on a lesson to download it for offline viewing.',
  later: 'Nothing saved yet. Use ⋮ on a lesson to watch it later.',
  completed: 'No lessons completed here yet.',
};

function Empty({ v }: { v: V }) {
  return (
    <View style={s.emptyBox}>
      <Text style={s.empty}>{v.narrowed ? EMPTY.all : EMPTY[v.tab]}</Text>
      {v.narrowed ? <ClearFilters onPress={v.clear} /> : null}
    </View>
  );
}

/** Before any lesson of the learner's classes is recorded. */
function NoLessons() {
  return (
    <View style={s.emptyBox}>
      <Text style={s.sideTitle}>No video lessons yet</Text>
      <Text style={s.empty}>When your teachers record lessons for your classes, they appear here.</Text>
    </View>
  );
}

/** A lesson as its card says it: the subject too, where lessons of several stand together. */
function card(v: V, l: VideoLessonItem) {
  const locked = v.locked(l);
  const where = v.subject === EVERY ? [l.subject] : [];
  return {
    key: l.id,
    title: l.title,
    facts: [[...where, `Lesson ${l.n}`].join(' • ')],
    thumb: (height: number) => <ChalkThumb l={l} height={height} />,
    stats: <LessonStats l={l} size={11.5} />,
    chip: <StatusChip l={l} locked={locked} small />,
    menu: <Menu v={v} l={l} />,
    onOpen: () => v.open(l),
    locked,
  };
}

/** Continue Watching with the progress beside it on a laptop, one below the other where there is less room. */
function Top({ v, width, wide }: { v: V; width: number; wide: boolean }) {
  const beside = wide && width >= BESIDE_MIN && v.cont !== undefined;
  return (
    <View style={beside ? s.topBeside : s.top}>
      <Continue v={v} phone={!wide} />
      <Progress v={v} beside={beside} line={wide && !beside} />
    </View>
  );
}

const lessonsWord = (n: number) => countOf(n, 'lesson');

/** Video Lessons, on a laptop and on a phone. */
export function VideoLessons({ hub, subject }: { hub: VideoHub; subject?: string }) {
  const { wide } = useShell();
  const v = useVideoLessons(hub, subject);
  const { paged } = v;
  const where = v.topic === 'all' ? v.subject : v.topic;
  const range = paged.total ? `${paged.from}–${paged.to} of ${lessonsWord(paged.total)}` : undefined;
  return (
    <VideoShelf
      tab="lessons"
      title="Video Lessons"
      sub={wide ? 'Watch, learn and master topics with high-quality, exam-focused video lessons.' : 'Exam-focused lessons to watch at your own pace.'}
      hero={hub.hero}
      top={hub.lessons.length ? (width) => <Top v={v} width={width} wide={wide} /> : undefined}
      search={<LessonSearch label="Search lessons" value={v.words} onChange={v.setWords} />}
      filters={<LessonFilters v={v} />}
      chosen={where || undefined}
      heading={where || 'All subjects'}
      count={range && v.topicDone !== undefined ? `${range} • ${v.topicDone} completed` : range}
      sort={<Picker label="Sort" icon="sync" value={v.sort} options={v.sortOptions} onChange={v.setSort} width={wide ? SORT_WIDTH : undefined} />}
      videos={paged.items.map((l) => card(v, l))}
      note={hub.lessons.length === 0 ? <NoLessons /> : paged.total === 0 ? <Empty v={v} /> : undefined}
      page={paged.page}
      pages={paged.pages}
      onPage={v.setPage}
      show={`Show ${lessonsWord(paged.total)}`}
    />
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  top: { gap: 16 },
  topBeside: { flexDirection: 'row', alignItems: 'stretch', gap: 16 },
  cont: { flexGrow: 1, flexShrink: 1, minWidth: 0, flexDirection: 'row', gap: 22, padding: 18, borderRadius: 16, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.blueSoft },
  contP: { flexDirection: 'column', gap: 12, padding: 14 },
  contThumb: { width: 283 },
  contThumbP: { width: '100%' },
  contKicker: { fontSize: 14, fontWeight: '600', color: L.blue },
  contTitle: { marginTop: 8, fontSize: 18, lineHeight: 24, fontWeight: '700', color: L.navy },
  contMeta: { marginTop: 6, fontSize: 14, color: L.body },
  contTime: { marginTop: 14, fontSize: 14, color: L.ink },
  bar: { marginTop: 8, width: '100%', maxWidth: 296, height: 6, borderRadius: 3, backgroundColor: Maple.blueSelected },
  barFill: { height: 6, borderRadius: 3, backgroundColor: L.blue },
  contStats: { marginTop: 10 },
  contActions: { alignItems: 'center', gap: 16 },
  contActionsP: { alignItems: 'stretch' },
  contTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  resume: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, height: 40, borderRadius: 20, backgroundColor: L.blue },
  resumeText: { fontSize: 14.5, fontWeight: '600', color: L.white },
  restart: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  restartText: { fontSize: 14, fontWeight: '600', color: L.blue },
  side: { padding: 20, borderRadius: 16, borderWidth: 1, borderColor: L.line, backgroundColor: L.white },
  sideBeside: { width: 360 },
  sideLine: { flexDirection: 'row', alignItems: 'center', gap: 20, paddingVertical: 16 },
  lineWords: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 6 },
  progAcross: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 26, rowGap: 6 },
  sideTitle: { fontSize: 19, lineHeight: 25, fontWeight: '700', color: L.navy },
  progRow: { marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 22 },
  progList: { flexShrink: 1, gap: 12 },
  progLine: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  progText: { flexShrink: 1, fontSize: 14.5, color: L.ink },
  quiz: { marginTop: 14, height: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 12, backgroundColor: Maple.blueSelected },
  quizLine: { marginTop: 0, paddingHorizontal: 20 },
  quizText: { fontSize: 15, fontWeight: '600', color: L.blue },
  emptyBox: { alignItems: 'center', gap: 8, paddingVertical: 26 },
  empty: { fontSize: 14, color: L.body, textAlign: 'center' },
});
