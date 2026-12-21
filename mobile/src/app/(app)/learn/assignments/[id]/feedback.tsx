import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PageScroll } from '@/components/shell/PageScroll';
import { Button, ErrorText, Loading } from '@/components/ui';
import { AnnotatedViewer, VideoWalkthroughCard } from '@/features/learner/feedback/FeedbackMedia';
import {
  type Feedback,
  GradedChip,
  RaceBreakdown,
  RemedialPracticeCard,
  ScoreBanner,
  TeacherCard,
} from '@/features/learner/feedback/FeedbackParts';
import { useLearnerAssignmentFeedback, useSaveRemedialPractice } from '@/features/learner/records-api';
import { Crumbs } from '@/features/learner/work/Crumbs';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';
import { mockData } from '@/lib/mock';

const NAVY = '#2A4A73';
const INK = '#13233A';
const BODY = '#445870';
const MUTED = '#667B94';
const BORDER = '#DCE5F0';
const PAGE_BG = '#EEF3F9';
const TOAST_MS = 2800;

type TabKey = 'Overview' | 'Detailed feedback' | 'Annotated work' | 'Voice & video' | 'Remedial practice';
const TABS: readonly { key: TabKey; icon: IconName }[] = [
  { key: 'Overview', icon: 'doc' },
  { key: 'Detailed feedback', icon: 'list' },
  { key: 'Annotated work', icon: 'image' },
  { key: 'Voice & video', icon: 'play' },
  { key: 'Remedial practice', icon: 'target' },
];

function FeedbackHeader({ f, compact }: { f: Feedback; compact: boolean }) {
  return (
    <View style={styles.headerBlock}>
      <View style={[styles.brandBar, compact && styles.brandBarCompact]}>
        <Crumbs items={(compact ? f.phoneCrumbs : f.crumbs).map((label) => ({ label }))} />
      </View>

      <View style={styles.titleRow}>
        <Text style={[styles.pageTitle, compact && styles.pageTitleCompact]} {...PAGE_TITLE}>
          {f.title}
        </Text>
        <GradedChip small={compact} />
        {!compact ? <View style={styles.titleDiv} /> : null}
        <View style={styles.metaChip}>
          <Icon name="calendar" size={14} color={BODY} />
          <Text style={styles.metaText}>{f.submitted}</Text>
        </View>
        <View style={styles.metaChip}>
          <Icon name="calendar" size={14} color={BODY} />
          <Text style={styles.metaText}>{f.graded}</Text>
        </View>
      </View>
    </View>
  );
}

function NextStepsBar({ f, onPractice, compact }: { f: Feedback; onPractice: () => void; compact: boolean }) {
  const practiceStep = f.next?.find((n) => n.key === 'practice');
  const practiceSub = practiceStep?.sub || `${f.practice?.length || 5} questions on Units`;

  return (
    <View style={[styles.nextBar, compact && styles.nextBarCompact]}>
      <View style={styles.nextLeft}>
        <View style={styles.nextTitleRow}>
          <Icon name="target" size={19} color={NAVY} />
          <Text style={styles.nextTitle}>Next steps</Text>
        </View>
        {!compact ? <View style={styles.nextDiv} /> : null}
        <Text style={styles.nextSummary}>
          {f.nextStepsSummary || 'Build on your progress and address the units concept.'}
        </Text>
      </View>

      <View style={[styles.nextBtns, compact && styles.nextBtnsCompact]}>
        <Pressable style={styles.primaryCta} onPress={onPractice} accessibilityRole="button">
          <Icon name="playFill" size={13} color="#FFFFFF" />
          <View>
            <Text style={styles.primaryCtaTitle}>Start remedial practice</Text>
            <Text style={styles.primaryCtaSub}>{practiceSub}</Text>
          </View>
        </Pressable>

        <Pressable style={styles.outlineCta} onPress={() => router.push('/messages')} accessibilityRole="button">
          <Icon name="chatBubble" size={15} color={INK} />
          <Text style={styles.outlineCtaText}>Open chat</Text>
        </Pressable>

        <Pressable style={styles.outlineCta} onPress={() => router.push('/learn/live')} accessibilityRole="button">
          <Icon name="calendar" size={15} color={INK} />
          <Text style={styles.outlineCtaText}>Book live class</Text>
        </Pressable>
      </View>
    </View>
  );
}

function FeedbackView({
  f,
  onSavePractice,
}: {
  f: Feedback;
  onSavePractice?: (res: { correct: number; total: number; picks: readonly (number | null)[] }) => void;
}) {
  const { width } = useWindowDimensions();
  const compact = width < 1020;
  const [tab, setTab] = useState<TabKey>('Overview');
  const [toast, setToast] = useState<string | null>(null);

  const onDownload = () => {
    setToast('Annotated PDF downloaded • available offline');
    setTimeout(() => setToast(null), TOAST_MS);
  };

  return (
    <View style={styles.page}>
      <PageScroll style={styles.page} contentContainerStyle={styles.scrollContent}>
        <View style={styles.frame}>
          <View style={styles.topSection}>
            <FeedbackHeader f={f} compact={compact} />
            <ScoreBanner f={f} compact={compact} />
          </View>

          <View style={styles.tabsBar} accessibilityRole="tablist">
            {TABS.map((t) => {
              const active = tab === t.key;
              return (
                <Pressable
                  key={t.key}
                  style={styles.tabItem}
                  onPress={() => setTab(t.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}>
                  <Icon name={t.icon} size={15} color={active ? NAVY : MUTED} />
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>{t.key}</Text>
                  {active ? <View style={styles.tabUnderline} /> : null}
                </Pressable>
              );
            })}
          </View>

          <View style={styles.contentArea}>
            {tab === 'Remedial practice' ? (
              <RemedialPracticeCard f={f} onComplete={onSavePractice} />
            ) : (
              <>
                <View style={[styles.twoCol, compact && styles.twoColCompact]}>
                  <View style={compact ? styles.fullCol : styles.leftCol}>
                    {!compact || tab === 'Overview' || tab === 'Detailed feedback' ? (
                      <View style={[styles.card, tab === 'Detailed feedback' && styles.cardFocus]}>
                        <RaceBreakdown f={f} phone={compact} />
                      </View>
                    ) : null}

                    {!compact || tab === 'Overview' || tab === 'Detailed feedback' || tab === 'Voice & video' ? (
                      <View style={[styles.card, tab === 'Voice & video' && styles.cardFocus]}>
                        <TeacherCard f={f} phone={compact} />
                      </View>
                    ) : null}
                  </View>

                  <View style={compact ? styles.fullCol : styles.rightCol}>
                    {!compact || tab === 'Overview' || tab === 'Annotated work' ? (
                      <View style={[styles.card, tab === 'Annotated work' && styles.cardFocus]}>
                        <AnnotatedViewer f={f} onDownload={onDownload} compact={compact} />
                      </View>
                    ) : null}

                    {!compact || tab === 'Overview' || tab === 'Voice & video' ? (
                      <View style={[styles.card, tab === 'Voice & video' && styles.cardFocus]}>
                        <VideoWalkthroughCard
                          key={tab === 'Voice & video' ? 'open' : 'card'}
                          f={f}
                          expanded={tab === 'Voice & video'}
                          compact={compact}
                        />
                      </View>
                    ) : null}
                  </View>
                </View>

                <NextStepsBar f={f} onPractice={() => setTab('Remedial practice')} compact={compact} />
              </>
            )}
          </View>
        </View>
      </PageScroll>

      {toast ? (
        <View style={styles.toast} pointerEvents="none" accessibilityLiveRegion="polite">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}
    </View>
  );
}

function LiveAssignmentFeedback({ id }: { id: string }) {
  const query = useLearnerAssignmentFeedback(id);
  const savePractice = useSaveRemedialPractice(id);

  if (query.isPending && !query.data) {
    return (
      <View style={styles.stateWrap}>
        <Loading label="Loading feedback" />
      </View>
    );
  }
  if (query.isError || !query.data) {
    return (
      <View style={styles.stateWrap}>
        <ErrorText message={query.error?.message ?? 'Could not load assignment feedback.'} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }
  return (
    <FeedbackView
      f={query.data}
      onSavePractice={(res) => {
        savePractice.mutate(res);
      }}
    />
  );
}

/** Learner Assignment Feedback ("Forces in motion", approved reference design). */
export default function FeedbackScreen() {
  const mock = useMemo(() => mockData(), []);
  const { id } = useLocalSearchParams<{ id: string }>();
  const ref = String(id ?? 'm7');
  if (!mock) return <LiveAssignmentFeedback id={ref} />;
  return <FeedbackView f={mock.learner.assignmentFeedback} />;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: PAGE_BG },
  scrollContent: { alignItems: 'center', paddingVertical: 14, paddingHorizontal: 14, paddingBottom: 40 },
  frame: {
    width: '100%',
    maxWidth: 1380,
    borderRadius: 16,
    backgroundColor: '#F5F8FC',
    borderWidth: 1,
    borderColor: '#D8E3F0',
    overflow: 'hidden',
  },
  topSection: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
    paddingTop: 14,
    paddingBottom: 16,
    gap: 12,
  },
  headerBlock: { gap: 8 },
  brandBar: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  brandBarCompact: { gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  pageTitle: { fontSize: 28, fontWeight: '800', color: INK, letterSpacing: -0.6 },
  pageTitleCompact: { fontSize: 22 },
  titleDiv: { width: 1, height: 18, backgroundColor: '#D0DCEB' },
  metaChip: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontSize: 13.5, color: BODY, fontWeight: '500' },
  tabsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 20,
  },
  tabItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 13,
    position: 'relative',
  },
  tabText: { fontSize: 13.5, fontWeight: '600', color: MUTED },
  tabTextActive: { color: NAVY, fontWeight: '700' },
  tabUnderline: { position: 'absolute', left: 8, right: 8, bottom: 0, height: 2.5, backgroundColor: NAVY, borderRadius: 2 },
  contentArea: { padding: 18, gap: 16 },
  twoCol: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  twoColCompact: { flexDirection: 'column' },
  leftCol: { flex: 1.18, minWidth: 0, gap: 16 },
  rightCol: { flex: 0.92, minWidth: 0, gap: 16 },
  fullCol: { width: '100%', gap: 14 },
  card: {
    padding: 18,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
  cardFocus: { borderColor: '#9FBAD8' },
  nextBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
  nextBarCompact: { flexDirection: 'column', alignItems: 'stretch' },
  nextLeft: { flexDirection: 'row', alignItems: 'center', gap: 14, flex: 1, flexWrap: 'wrap' },
  nextTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nextTitle: { fontSize: 17, fontWeight: '800', color: INK },
  nextDiv: { width: 1, height: 26, backgroundColor: '#D0DCEB' },
  nextSummary: { fontSize: 13, color: BODY, lineHeight: 18, maxWidth: 240 },
  nextBtns: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  nextBtnsCompact: { flexDirection: 'column', alignItems: 'stretch' },
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: NAVY,
  },
  primaryCtaTitle: { fontSize: 13.5, fontWeight: '700', color: '#FFFFFF' },
  primaryCtaSub: { fontSize: 11.5, color: '#D7E5F5', marginTop: 1 },
  outlineCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD7E6',
    backgroundColor: '#FFFFFF',
  },
  outlineCtaText: { fontSize: 13.5, fontWeight: '700', color: INK },
  toast: { position: 'absolute', left: 16, right: 16, bottom: 28, alignItems: 'center' },
  toastText: {
    maxWidth: 480,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(15, 29, 48, 0.92)',
    fontSize: 13,
    fontWeight: '500',
    color: '#FFFFFF',
    textAlign: 'center',
    overflow: 'hidden',
  },
  stateWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12, backgroundColor: PAGE_BG },
});
