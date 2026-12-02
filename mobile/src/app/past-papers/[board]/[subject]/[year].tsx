import { Image } from '@/components/picture';
import { router, useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, EmptyState, Loading } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import { PhoneBar } from '@/features/public/PhoneBar';
import { crumbHref, HomeNav, PAPER_LINKS } from '@/features/public/HomeNav';
import { Brand, CARD_SHADOW, PUBLIC_WIDE } from '@/features/public/palette';
import { CompletePaper, PaperInfo, RelatedResources } from '@/features/public/paper/PaperAside';
import { PaperSidebar } from '@/features/public/paper/PaperSidebar';
import { HintCard, QuestionCard } from '@/features/public/paper/QuestionCard';
import { ToolsCard } from '@/features/public/paper/ToolsCard';
import { type PaperPage, samplePaperPage } from '@/features/public/paper/paper';
import { usePastPaper } from '@/features/public/paper/paper-api';
import { LightOnly } from '@/hooks/use-theme';
import { clockOf } from '@/lib/classroom';
import { mockData } from '@/lib/mock';
import { Maple } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { Overlay } from '@/constants/palette';

const PAPER_TABS = ['Paper 1', 'Paper 2', 'Marking Scheme', 'Exam Report', 'Related Resources'] as const;
const SHOWN_QUESTIONS = 10;
const TICK_MS = 1000;
// The past paper reference is 1252px wide: sidebar 162, middle column 773, right column 265.
const PAPER_REF_WIDTH = 1252;
const ASIDE = 265;
const PHONE_QUESTIONS = 5;

function useStopwatch(): [number, () => void] {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setSeconds((s) => s + 1), TICK_MS);
    return () => clearInterval(id);
  }, []);
  return [seconds, () => setSeconds(0)];
}

/** 00:12:34 style, always with hours, as on the reference timer. */
function longClock(seconds: number): string {
  const c = clockOf(seconds);
  return c.split(':').length === 2 ? `00:${c.padStart(5, '0')}` : c.padStart(8, '0');
}

type Params = { board?: string; subject?: string; year?: string };

/** The bar and a message, for a paper that is loading, missing or didn't load. */
function Notice({ wide, children }: { wide: boolean; children: React.ReactNode }) {
  return (
    <LightOnly>
      <SafeAreaView style={styles.safe}>
        <HomeNav wide={wide} active="Past Papers" />
        {children}
      </SafeAreaView>
    </LightOnly>
  );
}

function Missing({ wide }: { wide: boolean }) {
  return (
    <Notice wide={wide}>
      <EmptyState icon="search" title="We don't have that paper yet" body="Try another year or board, or browse every past paper." action={<Button label="Browse past papers" variant="secondary" compact onPress={() => router.push({ pathname: '/explore', params: { kind: 'paper' } })} />} />
    </Notice>
  );
}

/** A real build: the published paper at this address, from the API. */
function LivePastPaper({ board, subject, year, wide }: Params & { wide: boolean }) {
  const state = usePastPaper(board, subject, year);
  if (state.status === 'ready') return <PaperView page={state.page} sample={false} />;
  if (state.status === 'missing') return <Missing wide={wide} />;
  return (
    <Notice wide={wide}>
      {state.status === 'loading' ? <Loading label="Loading the past paper" /> : null}
      {state.status === 'failed' ? (
        <EmptyState icon="alert" title="The past paper didn’t load" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={state.retry} />} />
      ) : null}
    </Notice>
  );
}

/**
 * Inventory 6: a search-indexed page for one past exam. Question 1 is free
 * to answer and mark; the rest of the paper needs a free account. Sample
 * builds draw mock/public.ts; real builds draw the published paper.
 */
export default function PastPaperScreen() {
  const { board, subject, year } = useLocalSearchParams<Params>();
  const sample = useMemo(() => mockData()?.publicPages.pastPaperPages, []);
  const { width } = useWindowDimensions();
  const wide = width >= PUBLIC_WIDE;
  if (!sample) return <LivePastPaper board={board} subject={subject} year={year} wide={wide} />;
  const page = samplePaperPage(sample, board, subject, year);
  return page ? <PaperView page={page} sample /> : <Missing wide={wide} />;
}

/** The page as the design draws it; the sample also shows the design's tool grid and video lessons. */
function PaperView({ page, sample }: { page: PaperPage; sample: boolean }) {
  const { paper } = page;
  const { width } = useWindowDimensions();
  const wide = width >= PUBLIC_WIDE;
  const [seconds, resetClock] = useStopwatch();
  const [locked, setLocked] = useState<number | null>(null);
  const [tab, setTab] = useState<(typeof PAPER_TABS)[number]>('Paper 1');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  const here = `/past-papers/${paper.board}/${paper.subject}/${paper.year}`;
  const shownQuestions = Math.min(paper.questions, wide ? SHOWN_QUESTIONS : PHONE_QUESTIONS);

  const description = `Practise ${paper.title} online: answer Question 1 free with instant marking and a worked solution, then unlock the full paper and marking scheme on Maple.`;
  const share = async () => {
    try {
      await Share.share({ message: `${paper.title} past paper on Maple: ${here}` });
    } catch {
      // Sharing was cancelled; nothing to do.
    }
  };
  const facts = [
    { icon: 'school' as const, text: paper.boardName },
    { icon: 'chart' as const, text: paper.exam },
    { icon: 'book' as const, text: paper.subjectName },
    { icon: 'calendar' as const, text: paper.year },
    { icon: 'folder' as const, text: 'Both Papers' },
    { icon: 'download' as const, text: 'PDF · Interactive · Marking Scheme' },
  ];
  // Phones show the short facts, as the reference phone screen does.
  const shownFacts = wide ? facts : [{ icon: 'school' as const, text: paper.title.split(' ')[0] }, ...facts.slice(1, 5)];
  const crumbs = ['Past Papers', paper.title.split(' ')[0], paper.exam.split(' ')[0], paper.subjectName, paper.year];

  const main = (
    <View style={styles.main}>
      <Text style={styles.crumbs}>
        {crumbs.map((c, i) =>
          i === crumbs.length - 1 ? (
            <Text key={c}>{c}</Text>
          ) : (
            <Text key={c}>
              <Text onPress={() => router.push(crumbHref(c))} accessibilityRole="link">
                {c}
              </Text>
              {'  ›  '}
            </Text>
          ),
        )}
      </Text>
      <View style={styles.hero}>
        {wide && page.hero ? (
          <>
            <Image decorative source={page.hero} style={styles.heroPhoto} contentFit="cover" />
            <View style={styles.heroFade} />
          </>
        ) : null}
        <View style={[styles.heroRow, !wide && styles.heroRowPhone]}>
          {paper.crest ? <Image source={paper.crest} style={wide ? styles.crest : styles.crestSmall} contentFit="contain" accessibilityLabel={`${paper.boardName} crest`} /> : <Text style={styles.flag}>{paper.flag}</Text>}
          <View style={styles.flex}>
            <Text style={[styles.heroTitle, wide && styles.heroTitleWide]} {...PAGE_TITLE}>
              {paper.title}
            </Text>
            {page.sub ? <Text style={styles.heroSub}>{page.sub}</Text> : null}
            <View style={styles.facts}>
              {shownFacts.map((f) => (
                <View key={f.text} style={styles.fact}>
                  <Icon name={f.icon} size={15} color={Brand.ink} />
                  <Text style={styles.factText}>{f.text}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      </View>

      <View style={styles.tabsRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {PAPER_TABS.map((t) => {
            const on = t === tab;
            return (
              <Pressable key={t} style={[styles.tab, on && styles.tabOn]} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                <Text style={[styles.tabText, on && styles.tabTextOn]}>{t}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        {wide ? (
          <>
            <Pressable style={styles.ghost} onPress={() => router.push('/sign-up')} accessibilityRole="button">
              <Icon name="download" size={15} color={Brand.ink} />
              <Text style={styles.ghostText}>Download PDF</Text>
            </Pressable>
            <Pressable style={styles.ghost} onPress={share} accessibilityRole="button">
              <Icon name="share" size={15} color={Brand.ink} />
              <Text style={styles.ghostText}>Share</Text>
            </Pressable>
          </>
        ) : null}
      </View>

      {tab !== 'Paper 1' ? (
        <View style={styles.lockedNote}>
          <Icon name="lock" size={16} color={Brand.blue} />
          <Text style={styles.lockedText}>{`${tab} is part of the full paper. Create a free account to open it.`}</Text>
        </View>
      ) : null}

      <View style={styles.numbersRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.numbers}>
          {Array.from({ length: shownQuestions }, (_, i) => i + 1).map((n) => (
            <Pressable key={n} style={[styles.num, n === 1 && styles.numOn]} onPress={() => setLocked(n === 1 ? null : n)} accessibilityRole="button" accessibilityLabel={n === 1 ? 'Question 1, free' : `Question ${n}, needs a free account`}>
              <Text style={[styles.numText, n === 1 && styles.numTextOn]}>{String(n)}</Text>
            </Pressable>
          ))}
          {paper.questions > shownQuestions ? (
            <View style={styles.num}>
              <Text style={styles.numText}>…</Text>
            </View>
          ) : null}
          <Pressable style={styles.num} onPress={() => setLocked(2)} accessibilityRole="button" accessibilityLabel="Next question">
            <Icon name="chevronRight" size={16} color={Brand.ink} />
          </Pressable>
        </ScrollView>
        {wide ? (
        <>
        <View style={styles.timer} accessibilityLabel={`Time on this paper: ${clockOf(seconds)}`}>
          <Icon name="clock" size={16} color={Brand.ink} />
          <Text style={styles.timerText}>{longClock(seconds)}</Text>
        </View>
        <Pressable style={styles.ghost} onPress={resetClock} accessibilityRole="button">
          <Text style={styles.ghostText}>Reset</Text>
        </Pressable>
        </>
        ) : null}
      </View>
      {locked ? (
        <View style={styles.lockedNote} accessibilityLiveRegion="polite">
          <Icon name="lock" size={16} color={Brand.blue} />
          <Text style={styles.lockedText}>{`Question ${locked} is in the full paper. Create a free account to keep going.`}</Text>
          <Pressable onPress={() => router.push('/sign-up')} accessibilityRole="button">
            <Text style={styles.link}>Create account →</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={[styles.workRow, wide && styles.workRowWide]}>
        <View style={wide ? styles.flex : undefined}>
          <QuestionCard paper={paper} />
        </View>
        {wide ? (
          <View style={[styles.toolsCol, styles.toolsColWide]}>
            <ToolsCard formulae={paper.formulae} withToolGrid={sample} />
            <HintCard hint={paper.q1.hint} />
          </View>
        ) : (
          <View style={styles.toolsCol}>
            {/* Phones fold the tools and the hint away, as the reference phone screen does. */}
            <Pressable style={styles.fold} onPress={() => setToolsOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: toolsOpen }}>
              <Icon name="settings" size={17} color={Brand.ink} />
              <Text style={styles.foldText}>Tools</Text>
              <Icon name={toolsOpen ? 'chevronDown' : 'chevronRight'} size={16} color={Brand.ink} />
            </Pressable>
            {toolsOpen ? <ToolsCard formulae={paper.formulae} withToolGrid={sample} /> : null}
            <Pressable style={[styles.fold, styles.foldHint]} onPress={() => setHintOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: hintOpen }}>
              <Text style={styles.bulb}>💡</Text>
              <Text style={styles.foldText}>Need a hint?</Text>
              <Icon name={hintOpen ? 'chevronDown' : 'chevronRight'} size={16} color={Brand.ink} />
            </Pressable>
            {hintOpen ? <HintCard hint={paper.q1.hint} /> : null}
          </View>
        )}
      </View>

      <View style={[styles.navBar, !wide && styles.navBarPhone]}>
        <View style={styles.flex}>
          <Text style={styles.navTitle}>Question Navigation</Text>
          <View style={styles.legend}>
            <Text style={styles.legendItem}>
              <Text style={styles.legendFree}> 1 </Text>
              {'  Free'}
            </Text>
            <Text style={styles.legendItem}>🔒  Premium</Text>
            <Text style={styles.legendItem}>✅  Answered</Text>
            <Text style={styles.legendItem}>🚩  Flagged</Text>
          </View>
        </View>
        <Pressable style={[styles.next, !wide && styles.nextPhone]} onPress={() => setLocked(2)} accessibilityRole="button">
          <Text style={[styles.link, !wide && styles.nextPhoneText]}>Next Question →</Text>
        </Pressable>
      </View>
    </View>
  );

  const aside = (
    <View style={[styles.aside, wide && styles.asideWide]}>
      <CompletePaper benefits={page.benefits} />
      <PaperInfo paper={paper} />
      {page.videos.length > 0 ? <RelatedResources videos={page.videos} /> : null}
    </View>
  );

  return (
    <LightOnly>
      <Head>
        <title>{`${paper.title} Past Paper with Answers | Maple`}</title>
        <meta name="description" content={description} />
        <meta property="og:title" content={`${paper.title} Past Paper`} />
        <meta property="og:description" content={description} />
        <link rel="canonical" href={here} />
      </Head>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        {wide ? (
          <>
            <RefScale width={width}>
              <HomeNav wide tall fullWidth links={PAPER_LINKS} active="Past Papers" searchPlaceholder="Search subjects, topics, or past papers..." />
            </RefScale>
            <PageScroll style={styles.body}>
              <RefScale width={width} refWidth={PAPER_REF_WIDTH}>
                <View style={styles.deskRow}>
                  <PaperSidebar boards={page.boards} subjects={page.subjects} />
                  <View style={styles.deskPage}>
                    {main}
                    {aside}
                  </View>
                </View>
              </RefScale>
            </PageScroll>
          </>
        ) : (
          <>
            <PhoneBar />
            <PageScroll style={styles.body} contentContainerStyle={styles.page}>
              {main}
              {aside}
            </PageScroll>
          </>
        )}
      </SafeAreaView>
    </LightOnly>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Brand.surface },
  flex: { flex: 1 },
  body: { flex: 1, backgroundColor: Brand.canvas },
  bodyWide: { flexDirection: 'row' },
  page: { gap: 16, padding: 16 },
  deskRow: { flexDirection: 'row', width: PAPER_REF_WIDTH },
  deskPage: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 17, paddingTop: 10, paddingLeft: 20, paddingRight: 15, paddingBottom: 30 },
  heroRowPhone: { flexDirection: 'row-reverse', alignItems: 'flex-start' },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: Brand.line, backgroundColor: Brand.surface },
  foldHint: { backgroundColor: Maple.blueSoft, borderColor: Maple.blueSoft },
  foldText: { flex: 1, fontSize: 14, fontWeight: '600', color: Brand.ink },
  bulb: { fontSize: 16 },
  navBarPhone: { flexDirection: 'column', alignItems: 'stretch', backgroundColor: 'transparent', padding: 0, shadowOpacity: 0, elevation: 0 },
  nextPhone: { alignItems: 'center', paddingVertical: 14, borderRadius: 10, backgroundColor: Brand.blue },
  nextPhoneText: { color: Brand.surface, fontSize: 15 },
  main: { flex: 1, gap: 16, minWidth: 0 },
  aside: { gap: 16 },
  asideWide: { width: ASIDE },
  crumbs: { fontSize: 12, color: Brand.muted },
  hero: { borderRadius: 16, overflow: 'hidden', backgroundColor: Maple.blueSoft, padding: 22, minHeight: 150, justifyContent: 'center' },
  heroPhoto: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '38%', opacity: 0.9 },
  heroFade: { position: 'absolute', top: 0, bottom: 0, left: 0, right: '30%', backgroundColor: Overlay.tintEEF2FAA94 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  crest: { width: 72, height: 72 },
  crestSmall: { width: 48, height: 48 },
  flag: { fontSize: 56 },
  heroTitle: { fontSize: 26, fontWeight: '900', color: Brand.ink, letterSpacing: -0.6 },
  heroTitleWide: { fontSize: 32 },
  heroSub: { fontSize: 15, color: Brand.body, marginTop: 2 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 6, marginTop: 10 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  factText: { fontSize: 12, color: Brand.ink },
  tabsRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tabs: { gap: 4 },
  tab: { paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: Brand.blue },
  tabText: { fontSize: 14, color: Brand.body },
  tabTextOn: { color: Brand.blue, fontWeight: '700' },
  ghost: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 8, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.line },
  ghostText: { fontSize: 13, fontWeight: '600', color: Brand.ink },
  numbersRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  numbers: { gap: 8 },
  num: { width: 38, height: 38, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.line },
  numOn: { backgroundColor: Brand.blue, borderColor: Brand.blue },
  numText: { fontSize: 14, fontWeight: '600', color: Brand.ink },
  numTextOn: { color: Brand.surface },
  timer: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 8, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.line, marginLeft: 'auto' },
  timerText: { fontSize: 14, fontWeight: '700', color: Brand.ink, fontVariant: ['tabular-nums'] },
  lockedNote: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: 12, borderRadius: 10, backgroundColor: Brand.blueSoft },
  lockedText: { flex: 1, minWidth: 200, fontSize: 13, color: Brand.ink },
  link: { fontSize: 13, fontWeight: '700', color: Brand.blue },
  workRow: { gap: 9 },
  workRowWide: { flexDirection: 'row', alignItems: 'flex-start' },
  toolsCol: { gap: 16 },
  toolsColWide: { width: 258 },
  navBar: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 14, backgroundColor: Brand.surface, ...CARD_SHADOW },
  navTitle: { fontSize: 15, fontWeight: '800', color: Brand.ink },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, marginTop: 8 },
  legendItem: { fontSize: 12, color: Brand.body },
  legendFree: { color: Brand.surface, backgroundColor: Brand.blue, fontWeight: '700' },
  next: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: Brand.blue },
});
