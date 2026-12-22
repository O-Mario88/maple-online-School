/**
 * The Subject Library (/learn/subjects): what Subjects in the menu opens. It follows the learner's own
 * classes and curriculum, from their classes and their set-up, and gathers each subject's books and other
 * resources from the main library, its past papers from the past papers page and its recorded lessons, all
 * opened on the pages Maple already has for them. A hero names the class beside the reference's art; a strip counts what the class holds
 * and searches the main library for it; on a desk the class, its subjects and the learner's progress sit on
 * the left, the chosen subject in the middle and Continue Learning with the subject's topics on the right. On
 * a phone a subject opens on its own page. The class, subject, tab, topic and search sit in the address
 * (?level=, ?subject=, ?tab=, ?topic=, ?q=, ?page=), so Back returns to them. A learner with neither a class
 * nor a set-up is asked to set up their learning.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Icon } from '@/components/icon';
import { Image, type Tone } from '@/components/picture';
import { Button, EmptyState, ErrorText, Loading, Screen, SearchField, Tap, Type, useShell } from '@/components/ui';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';
import { PAGE_GUTTER, PAGE_MAX_WIDTH } from '@/lib/layout';
import { usePracticePapers } from '@/lib/learning/queries';

import { type ClassStats, classStats, levelLabel, type LibrarySubject, papersFor, pickLevel, pickSubject, type SubjectLevel, type SubjectLibrary as Library, subjectTotal } from './subject-library';
import { type PaperIndex, SubjectPanel } from './SubjectPanel';
import { Heading, Panel, ResourceRow, RowList, SubjectRow, ToneTile } from './SubjectParts';
import { SubjectSide } from './SubjectSide';
import { openResource, useClassResources, useSubjectLibrary } from './subjects-api';

const PAGE_SIZE = 20;
/** The reference's measures at 1440 wide: the banner's height, the strip's overlap of it, the stat and class tiles, the art. */
const HERO_HEIGHT = 164;
const STRIP_OVERLAP = 35;
const STAT_TILE = 30;
const SEARCH_WIDTH = 364;
const CLASS_TILE = 36;
const ART_WIDTH = 508;
const HERO_TEXT_WIDTH = 650;
const LEFT_WIDTH = 264;
const RIGHT_WIDTH = 306;
/** From this width the subject's topics and Continue Learning get a column of their own. */
const THREE_COLUMNS = 1180;

type Param = string | string[] | undefined;
const one = (p: Param) => (typeof p === 'string' ? p : '');
const pageOf = (p: Param) => {
  const n = Number(one(p));
  return Number.isInteger(n) && n > 1 ? n : 1;
};

export function SubjectLibraryScreen() {
  const library = useSubjectLibrary();
  if (library.isPending) return <Loading label="Loading your subjects" />;
  if (library.isError) {
    return (
      <Screen title="Subject Library" width="wide">
        <ErrorText message={library.error.message} />
        <Button label="Try again" variant="secondary" onPress={() => void library.refetch()} />
      </Screen>
    );
  }
  if (!library.data.context.ready) return <SetUp />;
  return <Ready library={library.data} />;
}

function SetUp() {
  return (
    <Screen title="Subject Library" width="wide">
      <EmptyState
        icon="cap"
        title="Let's personalize your learning"
        body="Tell Maple your curriculum, class and subjects, and your subjects, books, past papers and lessons gather here."
        action={<Button label="Set up my learning" onPress={() => router.push('/get-started')} />}
      />
    </Screen>
  );
}

/** Every past paper the past papers page offers. */
function usePaperIndex(): PaperIndex {
  const papers = usePracticePapers();
  return { list: papers.data ?? [], pending: papers.isPending, error: papers.error ? papers.error.message : null };
}

function Ready({ library }: { library: Library }) {
  const { wide } = useShell();
  const params = useLocalSearchParams<{ level?: string; subject?: string; q?: string; page?: string }>();
  const [search, setSearch] = useState(one(params.q));
  const papers = usePaperIndex();
  const level = pickLevel(params.level, library.context.levels);
  const atLevel = level ? library.subjects.filter((s) => s.level.id === level.id) : [];
  const selected = pickSubject(params.subject, library.subjects, level);
  const onSearch = (text: string) => {
    setSearch(text);
    router.setParams({ q: text || undefined, page: undefined });
  };
  const columns: ColumnsProps = { library, level, subjects: atLevel, selected, papers, search: search.trim(), page: pageOf(params.page) };
  return (
    <Screen
      width="wide"
      hero={
        <View style={st.heroBlock}>
          <Hero level={level} wide={wide} />
          <View style={[st.stripRow, wide && st.alongTopBar]}>
            <StatsStrip stats={classStats(atLevel, papers.list)} search={search} onSearch={onSearch} wide={wide} />
          </View>
        </View>
      }>
      {wide ? <Desk {...columns} /> : <Phone {...columns} />}
    </Screen>
  );
}

const HERO_ART = require('@/assets/images/subject-library-hero.png') as number;
/** The art's width over its height (748 × 156): books, a video lesson, past papers and a globe. */
const HERO_ART_RATIO = 748 / 156;

function Hero({ level, wide }: { level: SubjectLevel | null; wide: boolean }) {
  return (
    <View style={wide ? st.heroWide : st.heroPhone}>
      <LinearGradient colors={[Maple.blue, Maple.navy]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {/* The banner runs edge to edge; its words and art line up with the top bar's logo and account menu. */}
      <View style={wide ? [st.alongTopBar, st.heroInner] : st.heroText}>
        {wide ? <Image decorative source={HERO_ART} style={st.artWide} contentFit="contain" /> : null}
        <View style={wide ? st.heroTextWide : st.heroText}>
          <Type role="label" tone="onDark">
            {level ? `YOUR CLASS • ${levelLabel(level.name).toUpperCase()}` : 'YOUR CLASS'}
          </Type>
          <Type role="pageTitle" tone="onDark" style={wide ? st.heroTitle : undefined}>
            Subject Library
          </Type>
          <Type role={wide ? 'bodySecondary' : 'body'} tone="onDark">
            All your learning resources, organized by subject. Access digital books, past papers, video lessons, notes, worksheets and more.
          </Type>
        </View>
      </View>
      {wide ? null : <Image decorative source={HERO_ART} style={st.artPhone} contentFit="contain" />}
    </View>
  );
}

const STATS: readonly { key: keyof ClassStats; label: string; icon: IconName; tone: Tone }[] = [
  { key: 'subjects', label: 'Subjects', icon: 'book', tone: 'blue' },
  { key: 'resources', label: 'Total Resources', icon: 'layers', tone: 'blue' },
  { key: 'videos', label: 'Video Lessons', icon: 'play', tone: 'slate' },
  { key: 'papers', label: 'Past Papers', icon: 'doc', tone: 'blue' },
  { key: 'books', label: 'Digital Books', icon: 'book', tone: 'green' },
];

function StatsStrip({ stats, search, onSearch, wide }: { stats: ClassStats; search: string; onSearch: (t: string) => void; wide: boolean }) {
  return (
    <View style={[st.strip, wide && st.stripWide]}>
      <View style={[st.stats, wide && st.statsWide]}>
        {STATS.map((s, i) => (
          <View key={s.key} style={[st.stat, wide && st.statWide, wide && i > 0 && st.statRule]} accessible accessibilityLabel={`${s.label}: ${stats[s.key]}`}>
            <ToneTile icon={s.icon} tone={s.tone} size={STAT_TILE} />
            <View>
              <Type role="sectionTitle">{String(stats[s.key])}</Type>
              <Type role="meta">{s.label}</Type>
            </View>
          </View>
        ))}
      </View>
      <View style={wide ? st.searchWide : undefined}>
        <SearchField label="Search your class resources" placeholder="Search within your class resources…" value={search} onChangeText={onSearch} />
      </View>
    </View>
  );
}

interface ColumnsProps {
  library: Library;
  level: SubjectLevel | null;
  subjects: LibrarySubject[];
  selected: LibrarySubject | null;
  papers: PaperIndex;
  search: string;
  page: number;
}

const totalOf = (s: LibrarySubject, papers: PaperIndex) => subjectTotal(s, papersFor(s, papers.list).length);

function Desk({ library, level, subjects, selected, papers, search, page }: ColumnsProps) {
  const { width } = useWindowDimensions();
  const three = width >= THREE_COLUMNS;
  const choose = (s: LibrarySubject) => router.setParams({ subject: s.key, tab: undefined, topic: undefined, q: undefined, page: undefined });
  const side = selected && !search ? <SubjectSide subject={selected} /> : null;
  return (
    <View style={st.columns}>
      <View style={st.left}>
        <Panel>
          <ClassPicker library={library} level={level} />
          <View style={st.listHead}>
            <Heading icon="layers" title={`Subjects (${subjects.length})`} />
          </View>
          {subjects.length === 0 ? <Type role="bodySecondary">No subjects at this level yet.</Type> : null}
          {subjects.length > 0 ? (
            <RowList>
              {subjects.map((s, i) => (
                <SubjectRow key={s.key} subject={s} total={totalOf(s, papers)} selected={s.key === selected?.key} asLink={false} divided={i > 0} onPress={() => choose(s)} />
              ))}
            </RowList>
          ) : null}
        </Panel>
        <LearningProgress subjects={subjects} />
      </View>
      <View style={st.middle}>
        {search && level ? <SearchResults level={level} search={search} page={page} /> : null}
        {!search && selected ? <SubjectPanel subject={selected} curriculum={library.context.curriculum} papers={papers} /> : null}
        {!search && !selected ? <EmptyState icon="book" title="No subjects yet" body="Join a class or choose subjects in your set-up, and they appear here." /> : null}
        {three ? null : side}
      </View>
      {three && side ? <View style={st.right}>{side}</View> : null}
    </View>
  );
}

function Phone({ library, level, subjects, papers, search, page }: ColumnsProps) {
  return (
    <View style={st.phone}>
      <ClassPicker library={library} level={level} />
      {search && level ? (
        <SearchResults level={level} search={search} page={page} />
      ) : (
        <Panel title={`Subjects (${subjects.length})`} icon="layers">
          {subjects.length === 0 ? <Type role="bodySecondary">No subjects at this level yet. Join a class or choose subjects in your set-up.</Type> : null}
          {subjects.map((s) => (
            <SubjectRow key={s.key} subject={s} total={totalOf(s, papers)} selected={false} asLink onPress={() => openResource({ kind: 'subject', key: s.key })} />
          ))}
        </Panel>
      )}
      <LearningProgress subjects={subjects} />
    </View>
  );
}

/** The learner's class levels: their set-up's first, then those of their classes; one picks the subjects shown. */
function ClassPicker({ library, level }: { library: Library; level: SubjectLevel | null }) {
  const [open, setOpen] = useState(false);
  const levels = library.context.levels;
  const name = level ? levelLabel(level.name) : '';
  const choose = (l: SubjectLevel) => {
    setOpen(false);
    router.setParams({ level: String(l.id), subject: undefined, tab: undefined, topic: undefined, q: undefined, page: undefined });
  };
  const face = (
    <>
      <ToneTile icon="cap" size={CLASS_TILE} />
      <View style={st.grow}>
        <Type role="meta">My Class</Type>
        <Type role="cardTitle">{name}</Type>
      </View>
    </>
  );
  return (
    <View style={st.classCard}>
      {levels.length > 1 ? (
        <Tap role="button" hint="Changes the class shown" onPress={() => setOpen(!open)} style={st.picker} hoverStyle={st.hover}>
          {face}
          <Icon name={open ? 'chevronUp' : 'chevronDown'} size={IconSize.standard} color={Maple.secondary} />
        </Tap>
      ) : (
        <View style={st.picker}>{face}</View>
      )}
      {open
        ? levels.map((l) => (
            <Tap key={l.id} role="button" selected={l.id === level?.id} onPress={() => choose(l)} style={[st.option, l.id === level?.id && st.optionOn]} hoverStyle={st.hover}>
              <Type role="label">{levelLabel(l.name)}</Type>
            </Tap>
          ))
        : null}
    </View>
  );
}

/** The share of the class's recorded lessons the learner attended; hidden when the class has none. */
function LearningProgress({ subjects }: { subjects: readonly LibrarySubject[] }) {
  const lessons = subjects.reduce((n, s) => n + s.lessons, 0);
  const done = subjects.reduce((n, s) => n + s.done, 0);
  if (lessons === 0) return null;
  const share = done / lessons;
  return (
    <Panel>
      <View style={st.progressHead}>
        <ToneTile icon="chart" size={STAT_TILE} />
        <Type role="cardTitle">My Learning Progress</Type>
      </View>
      <View style={st.progressRow}>
        <Type role="kpi">{`${Math.round(share * 100)}%`}</Type>
        <Type role="bodySecondary">Lessons attended</Type>
      </View>
      <View style={st.track} accessible accessibilityRole="progressbar" accessibilityLabel={`${done} of ${lessons} recorded lessons attended`} accessibilityValue={{ min: 0, max: lessons, now: done }}>
        <View style={[st.fill, { width: `${Math.round(share * 100)}%` }]} />
      </View>
    </Panel>
  );
}

/** The main library's items for the class that match the search, a page at a time. */
function SearchResults({ level, search, page }: { level: SubjectLevel; search: string; page: number }) {
  const results = useClassResources(level.id, search, page);
  const pages = results.data ? Math.max(1, Math.ceil(results.data.count / PAGE_SIZE)) : 1;
  const turn = (to: number) => router.setParams({ page: to > 1 ? String(to) : undefined });
  return (
    <Panel title={`Results for “${search}” in ${level.name}`}>
      {results.isPending ? <Loading label="Searching your class resources" /> : null}
      {results.isError ? <ErrorText message={results.error.message} /> : null}
      {results.data && results.data.items.length === 0 ? <Type role="bodySecondary">Nothing in the library for {level.name} matches “{search}”.</Type> : null}
      {results.data && results.data.items.length > 0 ? (
        <RowList>
          {results.data.items.map((i) => (
            <ResourceRow key={i.id} id={i.id} title={i.title} contentType={i.content_type} detail={i.subject_name} />
          ))}
        </RowList>
      ) : null}
      {pages > 1 ? (
        <View style={st.pager}>
          <Button label="Previous" variant="secondary" size="compact" disabled={page <= 1} onPress={() => turn(page - 1)} />
          <Type role="meta">
            Page {Math.min(page, pages)} of {pages}
          </Type>
          <Button label="Next" variant="secondary" size="compact" disabled={page >= pages} onPress={() => turn(page + 1)} />
        </View>
      ) : null}
    </Panel>
  );
}

const st = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  heroBlock: { marginBottom: Space.xxs },
  heroWide: { height: HERO_HEIGHT, overflow: 'hidden' },
  /** The top bar's box: its width and gutter, centred. */
  alongTopBar: { width: '100%', maxWidth: PAGE_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: PAGE_GUTTER },
  heroInner: { flex: 1, paddingTop: Space.md },
  heroPhone: { overflow: 'hidden', padding: Space.md, paddingBottom: STRIP_OVERLAP + Space.md, gap: Space.md },
  heroText: { gap: Space.xxs },
  heroTextWide: { width: '48%', maxWidth: HERO_TEXT_WIDTH, gap: Space.xxs },
  heroTitle: { ...TypeScale.heroTitlePhone },
  artWide: { position: 'absolute', right: PAGE_GUTTER, top: Space.md, width: '36%', maxWidth: ART_WIDTH, aspectRatio: HERO_ART_RATIO },
  artPhone: { width: '100%', aspectRatio: HERO_ART_RATIO },
  stripRow: { marginTop: -STRIP_OVERLAP, paddingHorizontal: Space.md },
  strip: { backgroundColor: Maple.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, padding: Space.md, gap: Space.md },
  stripWide: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', paddingVertical: Space.sm, paddingLeft: Space.lg, paddingRight: Space.sm },
  /** On a desk the five stats keep one row; the search drops under them when the strip is too narrow for both. */
  statsWide: { flex: 0, flexBasis: 'auto', flexWrap: 'nowrap', gap: 0 },
  stats: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: Space.md },
  stat: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, flexBasis: 120, flexGrow: 1 },
  statWide: { flexBasis: 'auto', flexGrow: 0, flexShrink: 1, paddingRight: Space.lg },
  statRule: { borderLeftWidth: 1, borderLeftColor: Maple.border, paddingLeft: Space.lg },
  searchWide: { flexGrow: 0, flexShrink: 1, flexBasis: SEARCH_WIDTH },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  left: { width: LEFT_WIDTH, gap: Space.sm },
  middle: { flex: 1, minWidth: 0, gap: Space.xs },
  right: { width: RIGHT_WIDTH, gap: Space.md },
  classCard: { backgroundColor: Maple.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.controlLarge, gap: Space.xxs },
  listHead: { paddingTop: Space.xs, paddingHorizontal: Space.xxs },
  progressHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  progressRow: { flexDirection: 'row', alignItems: 'baseline', gap: Space.md, flexWrap: 'wrap' },
  track: { height: 8, borderRadius: Radii.pill, backgroundColor: Maple.blueSoft, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: Maple.blue },
  phone: { gap: Space.md },
  picker: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.xs, borderRadius: Radii.controlLarge },
  option: { padding: Space.sm, borderRadius: Radii.control },
  optionOn: { backgroundColor: Maple.blueSoft },
  hover: { backgroundColor: Maple.blueSoft },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.md },
});
