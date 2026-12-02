/**
 * The public past paper page, /past-papers/{board}/{subject}/{year} (Dec 2026 reference): one exam paper
 * with Question 1 free to answer and mark, its tools and hint, what an account adds and the paper's facts.
 * Real builds read the published paper from the API; sample builds draw mock/public.ts.
 */
import { router, useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import { type ReactNode, useMemo, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { PageScroll } from '@/components/shell/PageScroll';
import { Button, EmptyState, Loading, Tap } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { LightOnly } from '@/hooks/use-theme';
import { mockData } from '@/lib/mock';

import { HomeNav } from '../HomeNav';
import { PUBLIC_WIDE } from '../palette';
import { PhoneBar } from '../PhoneBar';
import { CompletePaper, PaperInfo } from './PaperAside';
import { LockedNote, PAPER_TABS, type PaperTab, PaperTabs, QuestionNav, QuestionNumbers } from './PaperControls';
import { PaperCrumbs, PaperHero } from './PaperHero';
import { type PaperPage, samplePaperPage } from './paper';
import { usePastPaper } from './paper-api';
import { HintCard, QuestionCard } from './QuestionCard';
import { ToolsCard } from './ToolsCard';

/** The reference's top bar for this page. */
const NAV_LINKS = ['Home', 'Explore', 'Live Classes', 'Past Papers', 'Curriculums', 'For Teachers'] as const;
const SEARCH_PLACEHOLDER = 'Search subjects, topics, or past papers';
/** The page's widest, the side column's width, and the tools panel's width beside the question. */
const COLUMN = 1480;
const ASIDE = 340;
const TOOLS = 330;
/** From this window width the bar has its search box and the account card and facts sit in a side column. */
const SIDE_COLUMN = 1280;
/** The tools sit beside the question once the main column is this wide, as in the reference; otherwise they follow it. */
const TOOLS_BESIDE_MAIN = 900;

/** How wide the main column is: the window (up to the page's widest), less its margins and any side column. */
function mainWidth(width: number, side: boolean): number {
  return Math.min(width, COLUMN) - 2 * Space.xxl - (side ? ASIDE + Space.xl : 0);
}

type Params = { board?: string; subject?: string; year?: string };

/** The bar and a message, for a paper that is loading, missing or didn't load. */
function Notice({ wide, children }: { wide: boolean; children: ReactNode }) {
  return (
    <LightOnly>
      <SafeAreaView style={s.safe}>
        {wide ? <HomeNav wide active="Past Papers" /> : <PhoneBar />}
        {children}
      </SafeAreaView>
    </LightOnly>
  );
}

function Missing({ wide }: { wide: boolean }) {
  return (
    <Notice wide={wide}>
      <EmptyState
        icon="search"
        title="We don't have that paper yet"
        body="Try another year or board, or browse every past paper."
        action={<Button label="Browse past papers" variant="secondary" compact onPress={() => router.push({ pathname: '/explore', params: { kind: 'paper' } })} />}
      />
    </Notice>
  );
}

/** A real build: the published paper at this address, from the API. */
function LivePastPaper({ board, subject, year, wide }: Params & { wide: boolean }) {
  const state = usePastPaper(board, subject, year);
  if (state.status === 'ready') return <PaperView page={state.page} />;
  if (state.status === 'missing') return <Missing wide={wide} />;
  return (
    <Notice wide={wide}>
      {state.status === 'loading' ? <Loading label="Loading the past paper" /> : null}
      {state.status === 'failed' ? <EmptyState icon="alert" title="The past paper didn’t load" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={state.retry} />} /> : null}
    </Notice>
  );
}

/** Inventory 6: a search-indexed page for one past exam. */
export function PastPaperPage() {
  const { board, subject, year } = useLocalSearchParams<Params>();
  const sample = useMemo(() => mockData()?.publicPages.pastPaperPages, []);
  const { width } = useWindowDimensions();
  const wide = width >= PUBLIC_WIDE;
  if (!sample) return <LivePastPaper board={board} subject={subject} year={year} wide={wide} />;
  const page = samplePaperPage(sample, board, subject, year);
  return page ? <PaperView page={page} /> : <Missing wide={wide} />;
}

/** A fold on phones: the tools and the hint open under their own row, as the reference phone screen does. */
function Fold({ label, icon, open, onToggle, tint, children }: { label: string; icon: 'settings' | 'bulb'; open: boolean; onToggle: () => void; tint?: boolean; children: ReactNode }) {
  return (
    <>
      <Tap label={label} onPress={onToggle} style={[s.fold, tint && s.foldTint]}>
        <Icon name={icon} size={IconSize.standard - 2} color={tint ? Maple.warning : Maple.navy} />
        <Text style={s.foldText}>{label}</Text>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={IconSize.inline} color={Maple.navy} />
      </Tap>
      {open ? children : null}
    </>
  );
}

/** The question with its tools: beside it on wide windows, under it on narrower ones, folded on phones. */
function WorkArea({ page, wide, beside }: { page: PaperPage; wide: boolean; beside: boolean }) {
  const { paper } = page;
  const [toolsOpen, setToolsOpen] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  if (!wide) {
    return (
      <View style={s.work}>
        <QuestionCard paper={paper} />
        <Fold label="Tools" icon="settings" open={toolsOpen} onToggle={() => setToolsOpen((o) => !o)}>
          <ToolsCard formulae={paper.formulae} />
        </Fold>
        <Fold label="Need a hint?" icon="bulb" tint open={hintOpen} onToggle={() => setHintOpen((o) => !o)}>
          <HintCard hint={paper.q1.hint} />
        </Fold>
      </View>
    );
  }
  return (
    <View style={[s.work, beside && s.workBeside]}>
      <View style={beside ? s.flex : undefined}>
        <QuestionCard paper={paper} />
      </View>
      <View style={beside ? s.tools : undefined}>
        <ToolsCard formulae={paper.formulae}>
          <HintCard hint={paper.q1.hint} />
        </ToolsCard>
      </View>
    </View>
  );
}

/** The page as the reference draws it, on the paper from the API (or the sample). */
function PaperView({ page }: { page: PaperPage }) {
  const { paper } = page;
  const { width } = useWindowDimensions();
  const wide = width >= PUBLIC_WIDE;
  const side = width >= SIDE_COLUMN;
  const half = wide && !side ? s.flex : undefined;
  const [tab, setTab] = useState<PaperTab>(PAPER_TABS[0]);
  const [locked, setLocked] = useState<number | null>(null);
  const here = `/past-papers/${paper.board}/${paper.subject}/${paper.year}`;
  const description = `Practise ${paper.title} online: answer Question 1 free with instant marking and a worked solution, then unlock the full paper and marking scheme on Maple.`;

  const main = (
    <View style={s.main}>
      <PaperCrumbs paper={paper} />
      <PaperHero page={page} wide={wide} />
      <PaperTabs paper={paper} tab={tab} onTab={setTab} wide={wide} />
      {tab !== PAPER_TABS[0] ? <LockedNote text={`${tab} is part of the full paper. Create a free account to open it.`} /> : null}
      <QuestionNumbers paper={paper} onLocked={setLocked} wide={wide} />
      {locked ? <LockedNote text={`Question ${locked} is in the full paper. Create a free account to keep going.`} /> : null}
      <WorkArea page={page} wide={wide} beside={mainWidth(width, side) >= TOOLS_BESIDE_MAIN} />
      <QuestionNav onNext={() => setLocked(2)} wide={wide} />
    </View>
  );
  const aside = (
    <View style={side ? s.asideSide : wide ? s.asideBelow : s.aside}>
      <View style={half}>
        <CompletePaper benefits={page.benefits} />
      </View>
      <View style={half}>
        <PaperInfo paper={paper} />
      </View>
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
      <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
        {wide ? <HomeNav wide tall={side} fullWidth={side} links={NAV_LINKS} active="Past Papers" searchPlaceholder={side ? SEARCH_PLACEHOLDER : undefined} /> : <PhoneBar />}
        <PageScroll style={s.scroll} contentContainerStyle={side ? s.columnSide : wide ? s.columnWide : s.column}>
          {main}
          {aside}
        </PageScroll>
      </SafeAreaView>
    </LightOnly>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Maple.surface },
  flex: { flex: 1, minWidth: 0 },
  scroll: { flex: 1, backgroundColor: Maple.canvas },
  column: { gap: Space.lg, padding: Space.md },
  columnWide: { width: '100%', maxWidth: COLUMN, alignSelf: 'center', gap: Space.xl, paddingHorizontal: Space.xxl, paddingTop: Space.lg, paddingBottom: Space.huge },
  columnSide: { width: '100%', maxWidth: COLUMN, alignSelf: 'center', flexDirection: 'row', alignItems: 'flex-start', gap: Space.xl, paddingHorizontal: Space.xxl, paddingTop: Space.lg, paddingBottom: Space.huge },
  main: { flex: 1, minWidth: 0, gap: Space.lg },
  aside: { gap: Space.lg },
  asideSide: { width: ASIDE, gap: Space.lg },
  /** Between tablet and desktop widths the account card and the facts share a row under the paper. */
  asideBelow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xl },
  work: { gap: Space.lg },
  workBeside: { flexDirection: 'row', alignItems: 'flex-start' },
  tools: { width: TOOLS },
  fold: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: ControlHeight.large, paddingHorizontal: Space.md, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  foldTint: { backgroundColor: Maple.warningSoft, borderColor: Maple.warningSoft },
  foldText: { ...TypeScale.label, fontWeight: '600', flex: 1, color: Maple.navy },
});
