import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { Button, ErrorText, Loading } from '@/components/ui';
import { AnnotatedViewer, VideoWalkthroughCard } from '@/features/learner/feedback/FeedbackMedia';
import {
  CorrectionCard,
  type Feedback,
  GradedChip,
  NextStepsCard,
  RaceBreakdown,
  RemedialPracticeCard,
  ScoreBanner,
  TeacherCard,
} from '@/features/learner/feedback/FeedbackParts';
import { useLearnerAssignmentFeedback, useSaveRemedialPractice } from '@/features/learner/records-api';
import { Crumbs } from '@/features/learner/work/WorkSide';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { mockData } from '@/lib/mock';

const NAVY = '#1E3E66';
const INK = '#111E32';
const BODY = '#4A5E75';
const MUTED = '#6A7E95';
const BORDER = '#E4EBF2';
const PAGE_BG = '#F6F8FB';
const TOAST_MS = 2800;

type TabKey = 'Overview' | 'Detailed feedback' | 'Annotated work' | 'Voice & video' | 'Remedial practice';
const TABS: readonly TabKey[] = ['Overview', 'Detailed feedback', 'Annotated work', 'Voice & video', 'Remedial practice'];

function FeedbackView({
  f,
  onSavePractice,
}: {
  f: Feedback;
  onSavePractice?: (res: { correct: number; total: number; picks: readonly (number | null)[] }) => void;
}) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1060;
  const isPhone = width < 640;
  const isTablet = !isDesktop && !isPhone;

  const [tab, setTab] = useState<TabKey>('Overview');
  const [toast, setToast] = useState<string | null>(null);

  const onDownload = () => {
    setToast('Annotated PDF downloaded · available offline');
    setTimeout(() => setToast(null), TOAST_MS);
  };

  const openPractice = () => setTab('Remedial practice');

  return (
    <View style={styles.page}>
      <PageScroll style={styles.page} contentContainerStyle={[styles.scroll, isPhone && styles.scrollPhone]}>
        <View style={styles.container}>
          {/* Header Block */}
          <View style={styles.headerBlock}>
            <Crumbs items={isPhone ? f.phoneCrumbs : f.crumbs} phone={isPhone} />
            <View style={styles.titleRow}>
              <Text style={[styles.pageTitle, isPhone && styles.pageTitlePhone]} {...PAGE_TITLE}>
                {f.title}
              </Text>
              <GradedChip small={isPhone} />
            </View>
            <Text style={styles.subLine}>{`${f.sub || 'S3 · Physics'}   /   ${f.submitted} · ${f.graded}`}</Text>
          </View>

          {/* Shared Score Banner */}
          <ScoreBanner f={f} compact={isPhone} />

          {/* Clean Underline Tabs */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.tabsScroll}
            contentContainerStyle={styles.tabsRow}
            accessibilityRole="tablist">
            {TABS.map((t) => {
              const active = tab === t;
              return (
                <Pressable
                  key={t}
                  style={styles.tabBtn}
                  onPress={() => setTab(t)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}>
                  <Text style={[styles.tabText, isPhone && styles.tabTextPhone, active && styles.tabTextActive]}>{t}</Text>
                  {active ? <View style={styles.tabLine} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Screen 11: Overview */}
          {tab === 'Overview' ? (
            isDesktop ? (
              <View style={styles.twoCol}>
                <View style={styles.leftCol}>
                  <View style={styles.card}>
                    <RaceBreakdown f={f} />
                  </View>
                  <View style={styles.card}>
                    <TeacherCard f={f} />
                  </View>
                </View>
                <View style={styles.rightCol}>
                  <View style={styles.card}>
                    <AnnotatedViewer f={f} onDownload={onDownload} />
                  </View>
                  <View style={styles.card}>
                    <NextStepsCard f={f} onStartPractice={openPractice} />
                  </View>
                </View>
              </View>
            ) : isTablet ? (
              <View style={styles.stack}>
                <View style={styles.card}>
                  <RaceBreakdown f={f} />
                </View>
                <View style={styles.card}>
                  <TeacherCard f={f} />
                </View>
                <View style={styles.tabletSplit}>
                  <View style={[styles.card, styles.half]}>
                    <AnnotatedViewer f={f} onDownload={onDownload} compact />
                  </View>
                  <View style={[styles.card, styles.half]}>
                    <NextStepsCard f={f} onStartPractice={openPractice} />
                  </View>
                </View>
              </View>
            ) : (
              <View style={styles.stack}>
                <View style={styles.card}>
                  <RaceBreakdown f={f} />
                </View>
                <View style={styles.card}>
                  <TeacherCard f={f} />
                </View>
                <View style={styles.card}>
                  <AnnotatedViewer f={f} onDownload={onDownload} compact />
                </View>
                <View style={styles.card}>
                  <NextStepsCard f={f} onStartPractice={openPractice} />
                </View>
              </View>
            )
          ) : null}

          {/* Screen 12: Detailed feedback */}
          {tab === 'Detailed feedback' ? (
            isDesktop ? (
              <View style={styles.twoCol}>
                <View style={styles.leftCol}>
                  <View style={styles.card}>
                    <RaceBreakdown f={f} />
                  </View>
                  <CorrectionCard formula={f.correctionFormula} />
                </View>
                <View style={styles.rightCol}>
                  <View style={styles.card}>
                    <TeacherCard f={f} />
                  </View>
                  <View style={styles.card}>
                    <NextStepsCard f={f} onStartPractice={openPractice} />
                  </View>
                </View>
              </View>
            ) : isTablet ? (
              <View style={styles.stack}>
                <View style={styles.card}>
                  <RaceBreakdown f={f} />
                </View>
                <CorrectionCard formula={f.correctionFormula} />
                <View style={styles.tabletSplit}>
                  <View style={[styles.card, styles.half]}>
                    <TeacherCard f={f} />
                  </View>
                  <View style={[styles.card, styles.half]}>
                    <NextStepsCard f={f} onStartPractice={openPractice} />
                  </View>
                </View>
              </View>
            ) : (
              <View style={styles.stack}>
                <View style={styles.card}>
                  <RaceBreakdown f={f} />
                </View>
                <CorrectionCard formula={f.correctionFormula} />
                <View style={styles.card}>
                  <TeacherCard f={f} />
                </View>
                <View style={styles.card}>
                  <NextStepsCard f={f} onStartPractice={openPractice} />
                </View>
              </View>
            )
          ) : null}

          {/* Screen 13: Annotated work */}
          {tab === 'Annotated work' ? (
            isDesktop ? (
              <View style={styles.twoCol}>
                <View style={styles.wideLeft}>
                  <View style={styles.card}>
                    <AnnotatedViewer f={f} onDownload={onDownload} large />
                  </View>
                </View>
                <View style={styles.sideRight}>
                  <View style={styles.card}>
                    <TeacherCard f={f} />
                  </View>
                  <View style={styles.card}>
                    <NextStepsCard f={f} onStartPractice={openPractice} />
                  </View>
                </View>
              </View>
            ) : isTablet ? (
              <View style={styles.stack}>
                <View style={styles.card}>
                  <AnnotatedViewer f={f} onDownload={onDownload} large />
                </View>
                <View style={styles.tabletSplit}>
                  <View style={[styles.card, styles.half]}>
                    <TeacherCard f={f} />
                  </View>
                  <View style={[styles.card, styles.half]}>
                    <NextStepsCard f={f} onStartPractice={openPractice} />
                  </View>
                </View>
              </View>
            ) : (
              <View style={styles.stack}>
                <View style={styles.card}>
                  <AnnotatedViewer f={f} onDownload={onDownload} compact />
                </View>
                <View style={styles.card}>
                  <TeacherCard f={f} />
                </View>
                <View style={styles.card}>
                  <NextStepsCard f={f} onStartPractice={openPractice} />
                </View>
              </View>
            )
          ) : null}

          {/* Screen 14: Voice & video */}
          {tab === 'Voice & video' ? (
            isDesktop ? (
              <View style={styles.twoCol}>
                <View style={styles.wideLeft}>
                  <View style={styles.card}>
                    <VideoWalkthroughCard f={f} />
                  </View>
                </View>
                <View style={styles.sideRight}>
                  <View style={styles.card}>
                    <TeacherCard f={f} />
                  </View>
                  <View style={styles.card}>
                    <NextStepsCard f={f} onStartPractice={openPractice} />
                  </View>
                </View>
              </View>
            ) : isTablet ? (
              <View style={styles.stack}>
                <View style={styles.card}>
                  <VideoWalkthroughCard f={f} />
                </View>
                <View style={styles.tabletSplit}>
                  <View style={[styles.card, styles.half]}>
                    <TeacherCard f={f} />
                  </View>
                  <View style={[styles.card, styles.half]}>
                    <NextStepsCard f={f} onStartPractice={openPractice} />
                  </View>
                </View>
              </View>
            ) : (
              <View style={styles.stack}>
                <Text style={styles.phoneSectionTitle}>Voice and video</Text>
                <View style={styles.card}>
                  <VideoWalkthroughCard f={f} compact />
                </View>
                <View style={styles.card}>
                  <TeacherCard f={f} />
                </View>
                <View style={styles.card}>
                  <NextStepsCard f={f} onStartPractice={openPractice} />
                </View>
              </View>
            )
          ) : null}

          {/* Screens 15 & 16: Remedial practice & Practice complete results */}
          {tab === 'Remedial practice' ? (
            <View style={styles.pracWrap}>
              {isPhone ? <Text style={styles.phoneSectionTitle}>Remedial practice</Text> : null}
              <RemedialPracticeCard f={f} onComplete={onSavePractice} />
            </View>
          ) : null}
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

/** Learner Assignment Feedback & Remedial Practice (approved Maple-Assignments Screens 11–16 across 1440 / 834 / 390px). */
export default function FeedbackScreen() {
  const mock = useMemo(() => mockData(), []);
  const { id } = useLocalSearchParams<{ id: string }>();
  const ref = String(id ?? 'm7');
  if (!mock) return <LiveAssignmentFeedback id={ref} />;
  return <FeedbackView f={mock.learner.assignmentFeedback} />;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: PAGE_BG },
  scroll: { alignItems: 'center', paddingVertical: 18, paddingHorizontal: 24, paddingBottom: 48 },
  scrollPhone: { paddingVertical: 12, paddingHorizontal: 14, paddingBottom: 36 },
  container: { width: '100%', maxWidth: 1240, gap: 16 },
  headerBlock: { gap: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  pageTitle: { fontSize: 28, fontWeight: '800', color: INK, letterSpacing: -0.6 },
  pageTitlePhone: { fontSize: 23 },
  subLine: { fontSize: 13.5, color: BODY, fontWeight: '500' },
  tabsScroll: { borderBottomWidth: 1, borderBottomColor: BORDER },
  tabsRow: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  tabBtn: { paddingBottom: 11, position: 'relative' },
  tabText: { fontSize: 13.5, fontWeight: '600', color: MUTED },
  tabTextPhone: { fontSize: 12.5 },
  tabTextActive: { color: INK, fontWeight: '700' },
  tabLine: { position: 'absolute', left: 0, right: 0, bottom: -1, height: 2.5, backgroundColor: NAVY, borderRadius: 2 },
  twoCol: { flexDirection: 'row', alignItems: 'flex-start', gap: 18 },
  leftCol: { flex: 1.25, minWidth: 0, gap: 16 },
  rightCol: { flex: 1, minWidth: 0, gap: 16 },
  wideLeft: { flex: 1.35, minWidth: 0, gap: 16 },
  sideRight: { flex: 0.95, minWidth: 0, gap: 16 },
  stack: { gap: 16 },
  tabletSplit: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  half: { flex: 1, minWidth: 0 },
  card: {
    padding: 20,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
  phoneSectionTitle: { fontSize: 16, fontWeight: '800', color: INK },
  pracWrap: { gap: 12, paddingTop: 4 },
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
