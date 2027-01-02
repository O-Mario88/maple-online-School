import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePageName } from '@/lib/auth/after-sign-in';
import { pageContentWidth } from '@/lib/layout';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Modal } from '@/components/ui/Modal';
import { Icon } from '@/components/icon';
import { Button, EmptyState, ErrorText, Loading, Screen, useContentWidth, useShell, usePageTitle } from '@/components/ui';
import { UpgradeNote } from '@/features/access/UpgradeNote';
import { Legend, NavGrid, NavStrip, Progress, WrittenNote } from '@/features/learner/exam/ExamNav';
import { AnswerBox, BLUE, BODY, CheckAnswer, Crumbs, INK, leaveExam, ORANGE, QuestionBody, QuestionHead, RED, SectionTabs, TimerCard } from '@/features/learner/exam/ExamParts';
import { SolutionTabs } from '@/features/learner/exam/ExamSolution';
import { type Exam, type ExamState, type HeldResult, type MarkAnswer, type Solution, useExam } from '@/features/learner/exam/useExam';
import { PaperHandIn } from '@/features/learner/exam/PaperHandIn';
import { SittingChoice } from '@/features/learner/exam/SittingChoice';
import { type KeptAnswers, keptAnswersFrom, RETRY_MS } from '@/features/learner/exam/useMockAnswers';
import { asMock, examFromPaper, examFromSitting, openedAt, paperToOpen, solutionFrom, solutionsOpen } from '@/features/learner/exam/live-exam';
import { type Filmed, isFilmed, walkthroughLabel, WalkthroughPlayer } from '@/features/learner/exam/Walkthrough';
import { RefScale } from '@/features/public/home/RefScale';
import { useAccess, useCountOpened, useRecheckPlan } from '@/lib/access/access-context';
import type { Answers } from '@/lib/exam';
import { API_URL } from '@/lib/api/client';
import { PlanNeeded, type SittingPlace, useAnswerPracticeQuestion, useKeepSittingPlace, usePracticePaper, usePracticePapers, usePracticeSitting, useRecordPracticeAttempt, useStartMock } from '@/lib/learning/queries';
import { mockData } from '@/lib/mock';
import { type DeviceCopy, useDeviceCopy } from '@/lib/work/device-copy';
import { Maple } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { Overlay, Palette } from '@/constants/palette';

/** The exam reference's page (x 18–1166, y 78–1002 at 1536 wide); the desktop layout uses its pixels. */
const EXAM_REF_WIDTH = 1148;
/** The reference's own side margins; trimmed so the page lines up with the top bar. */
const EXAM_TRIM = { left: 22, right: 14 } as const;
const EXAM_REF_HEIGHT = 924;

function NavButtons({ s, phone = false }: { s: ExamState; phone?: boolean }) {
  const n = s.q.n;
  return (
    <View style={[styles.navBtns, phone && styles.navBtnsP]}>
      <Pressable style={[styles.prev, phone && styles.btnP, n === 1 && styles.disabled]} onPress={() => s.go(n - 1)} disabled={n === 1} accessibilityRole="button" accessibilityLabel="Previous question">
        <View style={styles.flip}>
          <Icon name="arrowRight" size={17} color={BLUE} />
        </View>
        <Text style={styles.prevText}>Previous</Text>
      </Pressable>
      <Pressable style={[styles.next, phone && styles.btnP, n === s.total && styles.disabled]} onPress={() => s.go(n + 1)} disabled={n === s.total} accessibilityRole="button" accessibilityLabel="Next question">
        <Text style={styles.nextText}>{phone ? 'Next' : 'Next Question'}</Text>
        <Icon name="arrowRight" size={17} color={Maple.surface} />
      </Pressable>
    </View>
  );
}

/** The open question's walkthrough, where a teacher filmed one and the exam has its video. */
const filmedOf = (exam: Exam, s: ExamState): Filmed | null => (exam.video && isFilmed(s.q) ? s.q : null);

/**
 * Opens the walkthrough. A question with no filmed walkthrough has none to watch: on a phone the button
 * expands its worked solution, scheme and topic in place instead (`expanded` names that state).
 */
function WalkthroughButton({ filmed, onPress, phone = false, expanded = false }: { filmed: Filmed | null; onPress: () => void; phone?: boolean; expanded?: boolean }) {
  const canWatch = useAccess().hasFeature('videoExplainer');
  if (filmed && !canWatch) return <UpgradeNote what="The question video explainer" needs="premium" compact={phone} />;
  if (!filmed && !phone) return null;
  const label = filmed ? `Watch ${walkthroughLabel(filmed)}` : expanded ? 'Hide the Worked Solution' : 'See the Worked Solution';
  return (
    <Pressable style={phone ? styles.watchP : styles.watch} onPress={onPress} accessibilityRole="button" accessibilityState={filmed ? undefined : { expanded }}>
      <View style={phone ? styles.watchPlayP : styles.watchPlay}>
        <Icon name={filmed ? 'playFill' : expanded ? 'chevronUp' : 'book'} size={phone ? 13 : 11} color={Maple.surface} />
      </View>
      <Text style={phone ? styles.watchTextP : styles.watchText}>{label}</Text>
    </Pressable>
  );
}

/** The walkthrough as a full pop-up: the video, then the explanation, scheme and topic tabs. */
function WalkthroughSheet({ exam, s, open, onClose }: { exam: Exam; s: ExamState; open: boolean; onClose: () => void }) {
  // Read outside the modal: inside it the safe-area provider reports zero on iOS. Under the app shell the
  // top inset is the shell's (zero here), so the window's own inset keeps the sheet clear of the notch.
  const local = useSafeAreaInsets();
  const insets = { top: Math.max(local.top, initialWindowMetrics?.insets.top ?? 0), bottom: Math.max(local.bottom, initialWindowMetrics?.insets.bottom ?? 0) };
  const filmed = filmedOf(exam, s);
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose} transparent>
      <View style={[styles.sheetBg, { paddingTop: insets.top + 8, paddingBottom: insets.bottom }]}>
        <View style={styles.sheet}>
          {filmed && exam.video ? <WalkthroughPlayer key={s.q.n} q={filmed} frame={exam.video} onClose={onClose} /> : null}
          {/* A pop-up's own scroll, not a page's: no site footer inside it. */}
          <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={styles.sheetBody} contentContainerStyle={styles.sheetBodyIn}>
            <Text style={styles.sheetTeacher}>{exam.teacher ? `${exam.teacher} • Question ${s.q.n}` : `Question ${s.q.n}`}</Text>
            <SolutionTabs s={s} phone />
            <Pressable style={styles.sheetBack} onPress={onClose} accessibilityRole="button">
              <Text style={styles.prevText}>Back to question</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Said under Submit when the submitted attempt could not be kept; a mock's answers are on the server already. */
function KeepFailed({ mock }: { mock: boolean }) {
  return <ErrorText message={mock ? 'Your paper is not handed in yet. Keep this page open: Maple hands it in when your connection is back.' : 'Your result could not be saved to your practice history.'} />;
}

function OtherSection({ exam, s }: { exam: Exam; s: ExamState }) {
  const sec = exam.sections.find((x) => x.key === s.section);
  return (
    <View style={[styles.panel, styles.otherPanel]}>
      <Icon name="lock" size={28} color={BODY} />
      <Text style={styles.otherTitle}>{`${sec?.title}: ${sec?.sub}`}</Text>
      <Text style={styles.otherBody}>{`${sec?.title} opens when you submit Section A. Its structured answers are marked against the official scheme.`}</Text>
      <Pressable style={styles.otherBtn} onPress={() => s.setSection(exam.sections[0].key)} accessibilityRole="button">
        <Text style={styles.nextText}>Back to Section A</Text>
      </Pressable>
    </View>
  );
}

function Desktop({ exam, s, onExpand, keepFailed }: { exam: Exam; s: ExamState; onExpand: () => void; keepFailed: boolean }) {
  const titleType = usePageTitle();
  const [video, setVideo] = useState(true);
  const flagged = s.sheet.flagged.includes(s.q.n);
  // The walkthrough shows the working, so it waits for the answer to be checked too.
  const filmed = s.revealed ? filmedOf(exam, s) : null;
  return (
    <View style={styles.canvas}>
      <View style={styles.crumbsPos}>
        <Crumbs items={exam.crumbs} />
      </View>
      <Text style={[styles.title, titleType]} {...PAGE_TITLE}>
        {exam.title}
      </Text>
      <Text style={styles.sub} numberOfLines={2}>
        {exam.sub}
      </Text>
      <Pressable style={styles.exit} onPress={leaveExam} accessibilityRole="button">
        <Icon name="logout" size={17} color={RED} />
        <Text style={styles.exitText}>Exit Exam</Text>
      </Pressable>
      <View style={styles.timerPos}>
        {s.finished ? null : <TimerCard left={s.left} />}
      </View>
      <View style={styles.sectionsPos}>
        <SectionTabs exam={exam} s={s} />
      </View>

      {s.section === exam.sections[0].key ? (
        <>
          <View style={[styles.panel, styles.leftPanel]}>
            <QuestionHead s={s} />
            <QuestionBody s={s} />
            <View style={styles.checkPos}>
              <CheckAnswer s={s} />
            </View>
            <View style={styles.navPos}>
              <NavButtons s={s} />
            </View>
            <Pressable style={[styles.flag, flagged && styles.flagOn]} onPress={s.toggleFlag} accessibilityRole="switch" accessibilityState={{ checked: flagged }}>
              <Icon name={flagged ? 'bookmarkOn' : 'bookmark'} size={17} color={flagged ? ORANGE : INK} />
              <Text style={[styles.flagText, flagged && styles.flagTextOn]}>{flagged ? 'Flagged for Review' : 'Flag for Review'}</Text>
            </Pressable>
          </View>

          <View style={[styles.panel, styles.midPanel]}>
            {filmed ? (
              <View style={styles.watchRow}>
                <WalkthroughButton filmed={filmed} onPress={() => setVideo(true)} />
                {video ? (
                  <Pressable onPress={() => setVideo(false)} accessibilityRole="button" accessibilityLabel="Hide walkthrough" hitSlop={10}>
                    <Icon name="close" size={18} color={BODY} />
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {filmed && video && exam.video ? (
              <View style={styles.videoPos}>
                <WalkthroughPlayer key={s.q.n} q={filmed} frame={exam.video} onExpand={onExpand} />
              </View>
            ) : null}
            <View style={styles.tabsPos}>
              <PageScroll style={styles.flex}>
                <SolutionTabs s={s} />
              </PageScroll>
            </View>
            <AnswerBox s={s} />
          </View>
        </>
      ) : (
        <OtherSection exam={exam} s={s} />
      )}

      <View style={styles.side}>
        <Text style={styles.sideTitle}>Question Navigator</Text>
        <Legend />
        <NavGrid s={s} />
        <View style={styles.sideGap} />
        <Progress s={s} />
        <WrittenNote s={s} />
        {keepFailed ? <KeepFailed mock={s.mock} /> : null}
        <View style={styles.submitPos}>
          <PaperHandIn s={s} />
        </View>
      </View>
    </View>
  );
}

function Phone({ exam, s, onWatch, keepFailed }: { exam: Exam; s: ExamState; onWatch: () => void; keepFailed: boolean }) {
  // The question whose worked solution is expanded; moving on closes it.
  const [openQ, setOpenQ] = useState<number | null>(null);
  const filmed = s.revealed ? filmedOf(exam, s) : null;
  const expanded = openQ === s.q.n && !filmed;
  const press = () => (filmed ? onWatch() : setOpenQ(expanded ? null : s.q.n));
  return (
    <View style={styles.phoneRoot}>
      <PageScroll contentContainerStyle={styles.phonePage}>
        <View style={styles.phonePad}>
          <Crumbs items={exam.phoneCrumbs} phone />
          <View style={styles.phoneTitleRow}>
            <Text style={styles.phoneTitle} accessibilityRole="header">
              {exam.phoneTitle}
            </Text>
            {s.finished ? null : <TimerCard left={s.left} phone />}
          </View>
        </View>
        <NavStrip s={s} />
        <View style={styles.legendP}>
          <Legend phone />
        </View>
        <View style={styles.rule} />
        <View style={styles.phonePad}>
          <QuestionHead s={s} phone />
          <QuestionBody s={s} phone />
          <View style={styles.watchPos}>
            <CheckAnswer s={s} />
            {s.revealed ? <WalkthroughButton filmed={filmed} onPress={press} phone expanded={expanded} /> : null}
          </View>
          {expanded ? (
            <View style={styles.solutionP}>
              <SolutionTabs key={s.q.n} s={s} phone />
            </View>
          ) : null}
          <NavButtons s={s} phone />
        </View>
        <View style={styles.rule} />
        <View style={styles.phonePad}>
          <Text style={styles.autoTitle}>Auto-marking</Text>
          <AnswerBox s={s} phone />
          <Text style={styles.phoneProgress}>{`${s.marks.answered} of ${s.total} answered${s.marked && s.written === 0 ? ` • ${s.marks.correct} correct • ${s.marks.incorrect} incorrect` : ''}`}</Text>
          <WrittenNote s={s} />
          <PaperHandIn s={s} phone />
          {keepFailed ? <KeepFailed mock={s.mock} /> : null}
        </View>
      </PageScroll>
    </View>
  );
}

/** Inventory 22: the living past-paper exam simulator with a countdown, navigator, instant marking, the official scheme and teacher walkthroughs. */
export default function PaperScreen() {
  const mock = useMemo(() => mockData(), []);
  return mock ? <SampleSitting exam={mock.learner.examSimulator} /> : <LiveSitting />;
}

/** The sample paper's length, shown on the choice. */
const SAMPLE_MINUTES = 90;

/** The choice and the timed mock on the sample paper. */
function SampleSitting({ exam }: { exam: Exam }) {
  const [mode, setMode] = useState<Exam['mode']>();
  if (!mode) return <SittingChoice title={exam.title} minutes={SAMPLE_MINUTES} questions={exam.questions.length} onPractice={() => setMode('practice')} onMock={() => setMode('mock')} />;
  const fresh = { ...exam, start: { current: 1, answers: {}, flagged: [] } };
  return <ExamView exam={mode === 'mock' ? asMock(fresh, SAMPLE_MINUTES * 60) : fresh} />;
}

/** How long after its opening time a set paper is read again, and the longest a timer can wait. */
const OPENING_GRACE_MS = 1000;
const LONGEST_TIMER_MS = 2 ** 31 - 1;

/** A sitting that is over where the address names one, else the paper to sit. */
function LiveSitting() {
  const { id, attempt } = useLocalSearchParams<{ id?: string; attempt?: string }>();
  // Handing a paper in puts the sitting in its address, so a reload opens it again; until then the page stays as it is.
  const [own, setOwn] = useState<string | null>(null);
  if (id && attempt && attempt !== own) return <Reopened key={attempt} paper={Number(id)} attempt={Number(attempt)} />;
  return (
    <LivePaper
      onHandedIn={(sat) => {
        setOwn(String(sat));
        router.setParams({ attempt: String(sat) });
      }}
    />
  );
}

/** A finished sitting, or one on a paper Maple has withdrawn, to be read again. */
function Reopened({ paper, attempt }: { paper: number; attempt: number }) {
  const sat = usePracticeSitting(paper, attempt);
  const exam = useMemo(() => (sat.data ? examFromSitting(sat.data, API_URL) : null), [sat.data]);
  if (exam && exam.questions.length > 0) return <ExamView exam={exam} />;
  return (
    <Screen title="Exam Practice" back>
      {exam ? <EmptyState icon="doc" title="These questions are no longer on Maple" body={exam.sub} /> : sat.error ? <ErrorText message={sat.error.message} /> : <Loading label="Opening your answers" />}
    </Screen>
  );
}

/** The exam on a practice paper from the API: the one the address names, else the newest. */
function LivePaper({ onHandedIn }: { onHandedIn: (attempt: number) => void }) {
  const { id, question } = useLocalSearchParams<{ id?: string; question?: string }>();
  const papers = usePracticePapers();
  const open = paperToOpen(id, papers.data ?? []);
  const paper = usePracticePaper(open);
  // The server may know the month's free papers are used before this page does: how the learner stands is asked again.
  useRecheckPlan(paper.error instanceof PlanNeeded);
  // The address names the paper opened, so a reload keeps to it and the free plan counts that paper.
  useEffect(() => {
    if (!id && open) router.setParams({ id: String(open) });
  }, [id, open]);
  useCountOpened('/learn/paper', paper.data?.id ?? null);
  usePageName('/learn/paper', paper.data?.heading);
  const record = useRecordPracticeAttempt();
  const sendPlace = useKeepSittingPlace();
  const keepPlace = useMemo(() => (open ? (place: SittingPlace) => sendPlace({ id: open, ...place }) : undefined), [open, sendPlace]);
  const startMock = useStartMock();
  // How this sitting is taken, settled once: the paper read again after submitting has no sitting to pick up.
  const [sitting, setSitting] = useState<{ mode: 'practice' | 'mock'; seconds?: number } | null>(null);
  // A paper kept from an earlier visit may miss the sitting left since, so it waits to be read again.
  const data = paper.isFetchedAfterMount ? paper.data : undefined;
  if (data?.resume && !sitting) setSitting({ mode: data.resume.mode ?? 'practice' });
  const exam = useMemo(() => {
    if (!data || !sitting) return null;
    const read = openedAt(examFromPaper(data, API_URL), question);
    return sitting.seconds === undefined ? read : asMock(read, sitting.seconds, solutionsOpen(data.set));
  }, [data, sitting, question]);
  const paperId = data?.id;
  const opensOn = data ? solutionsOpen(data.set) : null;
  // A set paper that isn't open yet is read again as it opens, so the learner waiting for it can start.
  const work = data?.set?.assignment;
  const opensAt = work && !work.open && !work.sat ? work.opens_at : null;
  const { refetch } = paper;
  useEffect(() => {
    const wait = opensAt ? Date.parse(opensAt) - Date.now() + OPENING_GRACE_MS : 0;
    if (!opensAt || wait > LONGEST_TIMER_MS) return;
    const id = setTimeout(() => void refetch(), Math.max(OPENING_GRACE_MS, wait));
    return () => clearTimeout(id);
  }, [opensAt, refetch]);
  const mode = sitting?.mode ?? 'practice';
  const answer = useAnswerPracticeQuestion();
  const copy = useDeviceCopy(`paper.${open ?? 0}`, keptAnswersFrom);
  const keep = useMemo<Keep | undefined>(
    () =>
      paperId
        ? async (answers, completed, place) => {
            const kept = await record({ id: paperId, answers, completed, mode, ...place });
            if (completed) onHandedIn(kept.id);
            return {
              solutions: kept.solutions.map((x) => ({ n: x.n, solution: solutionFrom(x.solution) })),
              answers: { ...kept.answers, ...kept.written },
              held: kept.solutions_open_on && kept.correct !== null ? { correct: kept.correct, opensOn: opensOn ?? kept.solutions_open_on } : null,
            };
          }
        : undefined,
    [paperId, record, mode, opensOn, onHandedIn],
  );
  const markAnswer = useMemo<MarkAnswer | undefined>(
    () =>
      paperId
        ? async (n, given) => {
            const marked = await answer({ id: paperId, n, answer: given, mode });
            return { answer: marked.text ?? marked.option ?? given, solution: marked.solution ? solutionFrom(marked.solution) : null };
          }
        : undefined,
    [paperId, answer, mode],
  );
  if (data && !sitting)
    return (
      <SittingChoice
        title={data.heading}
        minutes={data.minutes}
        questions={data.questions.length}
        written={data.questions.filter((q) => q.kind === 'written').length}
        sample={data.label === 'sample'}
        set={data.set}
        busy={startMock.isPending}
        error={startMock.error?.message}
        onPractice={() => setSitting({ mode: 'practice' })}
        onMock={() => startMock.mutate(data.id, { onSuccess: (seconds) => setSitting({ mode: 'mock', seconds }) })}
      />
    );
  // The device's copy belongs to a person, so the paper waits until it is known who is sitting it.
  if (exam && copy) return <ExamView key={exam.id} exam={exam} keep={keep} keepPlace={keepPlace} markAnswer={markAnswer} copy={copy} />;
  const failed = paper.error ?? (open === null ? papers.error : null);
  const empty = open === null && papers.isSuccess;
  return (
    <Screen title="Exam Practice" back>
      {failed ? <ErrorText message={failed.message} /> : null}
      {empty ? (
        <EmptyState
          icon="timer"
          title="No practice papers yet"
          body="Papers you can answer against the clock appear here once Maple adds them. Past papers in the Digital Library are ready to read."
          action={<Button label="Open the Library" variant="secondary" onPress={() => router.push('/learn/library')} />}
        />
      ) : null}
      {!failed && !empty ? <Loading label="Loading the practice paper" /> : null}
    </Screen>
  );
}

/**
 * Keeps an attempt in the learner's practice history, with where they were when left part-way, and returns the
 * solutions it opens (every question's once submitted, or only the marks where they wait for a day); throws when it could not.
 */
type Keep = (answers: Answers, completed: boolean, place?: SittingPlace) => Promise<{ solutions: readonly { n: number; solution: Solution }[]; answers: Answers; held: HeldResult | null }>;

/**
 * Keeps the attempt: once when the paper is submitted or the clock runs out, and as an unfinished attempt
 * when the learner leaves part-way with answers checked. A mock that could not be handed in is tried again until it is;
 * handing it in twice changes nothing. Returns whether keeping the submitted one failed.
 * Sample builds pass no keep and keep nothing.
 */
function useKeepAttempt(s: ExamState, keep?: Keep): boolean {
  const [failed, setFailed] = useState(false);
  const place = (): SittingPlace => ({ current: s.sheet.current, flagged: s.sheet.flagged, seconds_left: s.left });
  const now = () => ({ answers: s.sheet.answers, done: s.done, keep, place: place(), open: s.open, hold: s.hold, handedIn: s.handedIn, mock: s.mock });
  const latest = useRef(now());
  // Declared first, so the effects below read this render's answers and place.
  useEffect(() => {
    latest.current = now();
  });
  useEffect(() => {
    if (!s.done || !latest.current.keep) return;
    let again: ReturnType<typeof setTimeout> | undefined;
    const send = () =>
      latest.current
        .keep?.(latest.current.answers, true)
        .then((kept) => {
          setFailed(false);
          if (latest.current.mock) latest.current.handedIn(kept.answers);
          latest.current.open(kept.solutions);
          if (kept.held) latest.current.hold(kept.held);
        })
        .catch(() => {
          setFailed(true);
          if (latest.current.mock) again = setTimeout(send, RETRY_MS);
        });
    void send();
    return () => clearTimeout(again);
  }, [s.done]);
  useEffect(
    () => () => {
      const { answers, done, keep: last, place: where } = latest.current;
      // Leaving part-way: nothing on screen is left to report a failure to; development builds log it.
      if (!done && last && Object.keys(answers).length > 0)
        last(answers, false, where).catch((error: unknown) => {
          if (__DEV__) console.warn('Could not keep the unfinished attempt', error);
        });
    },
    [],
  );
  return failed;
}

/** How long a question stays open before it is kept as the place, so skipping along the numbers sends one request. */
const PLACE_KEPT_AFTER_MS = 1000;

/**
 * Keeps the flags as they are put and the question they moved to, once there is a sitting to keep them with, so
 * closing the app or the tab outright loses neither. One that fails goes with the next, or on leaving.
 */
function useKeepSittingAt(s: ExamState, keepPlace?: (place: SittingPlace) => Promise<void>) {
  const { flagged, current } = s.sheet;
  const kept = useRef({ flagged, current });
  const begun = !s.done && (s.mock || s.marks.answered > 0);
  const where = useRef<SittingPlace>({});
  useEffect(() => {
    where.current = { current, flagged, ...(s.mock ? {} : { seconds_left: s.left }) };
  });
  useEffect(() => {
    if (!keepPlace || !begun) return;
    const flagsChanged = kept.current.flagged !== flagged;
    if (!flagsChanged && kept.current.current === current) return;
    const send = () => {
      kept.current = { flagged, current };
      keepPlace(where.current).catch((error: unknown) => {
        if (__DEV__) console.warn('Could not keep the place in the paper', error);
      });
    };
    if (flagsChanged) return send();
    const soon = setTimeout(send, PLACE_KEPT_AFTER_MS);
    return () => clearTimeout(soon);
  }, [flagged, current, begun, keepPlace]);
}

function ExamView({ exam, keep, keepPlace, markAnswer, copy }: { exam: Exam; keep?: Keep; keepPlace?: (place: SittingPlace) => Promise<void>; markAnswer?: MarkAnswer; copy?: DeviceCopy<KeptAnswers> }) {
  const s = useExam(exam, markAnswer, copy);
  const keepFailed = useKeepAttempt(s, keep);
  useKeepSittingAt(s, keepPlace);
  const [sheet, setSheet] = useState(false);
  const { wide } = useShell();
  const width = useContentWidth();
  const sheetView = <WalkthroughSheet exam={exam} s={s} open={sheet} onClose={() => setSheet(false)} />;
  if (!wide)
    return (
      <>
        <Phone exam={exam} s={s} onWatch={() => setSheet(true)} keepFailed={keepFailed} />
        {sheetView}
      </>
    );
  return (
    <PageScroll style={styles.deskBg} contentContainerStyle={styles.deskWrap}>
      <RefScale width={pageContentWidth(width)} trim={EXAM_TRIM} refWidth={EXAM_REF_WIDTH}>
        <Desktop exam={exam} s={s} onExpand={() => setSheet(true)} keepFailed={keepFailed} />
      </RefScale>
      {sheetView}
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flip: { transform: [{ scaleX: -1 }] },
  deskBg: { backgroundColor: Maple.canvas },
  deskWrap: { alignItems: 'center', paddingVertical: 16 },
  canvas: { width: EXAM_REF_WIDTH, height: EXAM_REF_HEIGHT, borderRadius: 12, backgroundColor: Maple.canvas },
  crumbsPos: { position: 'absolute', left: 22, top: 20 },
  title: { position: 'absolute', left: 22, top: 46, fontSize: 29, fontWeight: '800', color: INK, letterSpacing: -0.6 },
  // Kept clear of Exit Exam and the clock beside it, and of the sections under it.
  sub: { position: 'absolute', left: 22, top: 84, width: 640, fontSize: 15, lineHeight: 18, color: BODY },
  exit: { position: 'absolute', left: 678, top: 37, width: 128, height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 5, borderWidth: 1.5, borderColor: Palette.red300c, backgroundColor: Maple.errorSoft },
  exitText: { fontSize: 14, color: Maple.errorText },
  timerPos: { position: 'absolute', left: 828, top: 20, width: 306 },
  sectionsPos: { position: 'absolute', left: 22, top: 123 },
  panel: { position: 'absolute', top: 198, height: 714, borderRadius: 13, backgroundColor: Maple.surface, borderWidth: 1, borderColor: Maple.border },
  leftPanel: { left: 16, width: 416, padding: 15 },
  navPos: { position: 'absolute', left: 17, top: 621, width: 385 },
  checkPos: { position: 'absolute', left: 17, top: 566, width: 385 },
  solutionP: { marginTop: 4, marginBottom: 12 },
  flag: { position: 'absolute', left: 16, top: 672, height: 34, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderRadius: 5, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  flagOn: { borderColor: Palette.amber300c, backgroundColor: Maple.warningSoft },
  flagText: { fontSize: 13, color: INK },
  flagTextOn: { color: ORANGE },
  midPanel: { left: 437, width: 415, paddingTop: 12, paddingBottom: 50, paddingHorizontal: 10 },
  watchRow: { height: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 8 },
  watch: { height: 28, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 4, paddingRight: 10, borderRadius: 5, backgroundColor: Maple.blueSoft },
  watchPlay: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 4, backgroundColor: BLUE },
  watchText: { fontSize: 13.5, color: BLUE },
  videoPos: { marginTop: 12 },
  tabsPos: { flex: 1, marginTop: 16, marginBottom: 14 },
  otherPanel: { left: 16, width: 836, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 40 },
  otherTitle: { fontSize: 18, fontWeight: '700', color: INK },
  otherBody: { maxWidth: 460, fontSize: 14, lineHeight: 21, color: BODY, textAlign: 'center' },
  otherBtn: { height: 42, paddingHorizontal: 22, justifyContent: 'center', borderRadius: 6, backgroundColor: Maple.blue },
  side: { position: 'absolute', left: 871, top: 122, width: 263, height: 790, paddingTop: 22, paddingHorizontal: 14, borderRadius: 13, backgroundColor: Maple.surface, borderWidth: 1, borderColor: Maple.border },
  sideTitle: { fontSize: 14.5, fontWeight: '700', color: INK },
  sideGap: { height: 22 },
  submitPos: { position: 'absolute', left: 7, right: 7, bottom: 26 },
  navBtns: { flexDirection: 'row', gap: 12 },
  navBtnsP: { gap: 15, marginTop: 12 },
  prev: { flex: 183, height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: 5, borderWidth: 1.5, borderColor: BLUE, backgroundColor: Maple.surface },
  next: { flex: 190, height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: 5, backgroundColor: Maple.blue },
  btnP: { flex: 1, height: 42 },
  disabled: { opacity: 0.45 },
  prevText: { fontSize: 14.5, color: BLUE },
  nextText: { fontSize: 14.5, fontWeight: '500', color: Maple.surface },
  phoneRoot: { flex: 1, backgroundColor: Maple.surface },
  phonePage: { paddingBottom: 110 },
  phonePad: { paddingHorizontal: 16 },
  phoneTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 12, marginBottom: 16 },
  phoneTitle: { flexShrink: 1, fontSize: 17, fontWeight: '800', color: INK, letterSpacing: -0.3 },
  legendP: { marginTop: 12, paddingHorizontal: 12 },
  rule: { height: 1, marginVertical: 14, backgroundColor: Maple.blueSelected },
  watchPos: { marginTop: 12, gap: 10 },
  watchP: { height: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, borderRadius: 6, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
  watchPlayP: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: BLUE },
  watchTextP: { fontSize: 13.5, fontWeight: '500', color: BLUE },
  autoTitle: { marginBottom: 10, fontSize: 13.5, fontWeight: '700', color: INK },
  phoneProgress: { marginTop: 14, marginBottom: 10, fontSize: 12, color: BODY },
  sheetBg: { flex: 1, alignItems: 'center', backgroundColor: Overlay.tint080C14A88 },
  sheet: { flex: 1, width: '100%', maxWidth: 760, padding: 12, gap: 12 },
  sheetBody: { flex: 1, borderRadius: 10, backgroundColor: Maple.surface },
  sheetBodyIn: { padding: 16, paddingBottom: 40 },
  sheetTeacher: { marginBottom: 6, fontSize: 12, color: BODY },
  sheetBack: { height: 42, alignItems: 'center', justifyContent: 'center', marginTop: 24, borderRadius: 6, borderWidth: 1.5, borderColor: BLUE },
});
