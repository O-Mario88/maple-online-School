import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { Button, ErrorText, Loading } from '@/components/ui';
import { useLearnerAssignmentWork, useSubmitLearnerAssignment } from '@/features/learner/records-api';
import { ScannerCard, VivaCard } from '@/features/learner/work/Capture';
import { WorkEditor } from '@/features/learner/work/WorkEditor';
import {
  ChecklistCard,
  Crumbs,
  DetailsCard,
  DueChip,
  FilesCard,
  InstructionsCard,
  ProgressInline,
  ResourcesCard,
  ScenarioTasksCard,
  SubmitCenterCard,
} from '@/features/learner/work/WorkSide';
import { useWork, type Work, type WorkPersistence, type WorkState, type WorkTab } from '@/features/learner/work/useWork';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { mockData } from '@/lib/mock';

const NAVY = '#1E3E66';
const INK = '#111E32';
const BODY = '#4A5E75';
const MUTED = '#6A7E95';
const BORDER = '#E4EBF2';
const PAGE_BG = '#F6F8FB';

type TopTab = 'Instructions' | 'My Work' | 'Submit' | 'Feedback';
const TOP_TABS: readonly TopTab[] = ['Instructions', 'My Work', 'Submit', 'Feedback'];

function openFeedbackRoute(ref: string, w: Work) {
  const target = w.status === 'graded' ? ref : 'm7';
  router.push({ pathname: '/learn/assignments/[id]/feedback', params: { id: target } });
}

function WorkspaceHeader({
  w,
  s,
  tab,
  setTab,
  routeRef,
  isPhone,
}: {
  w: Work;
  s: WorkState;
  tab: TopTab;
  setTab: (t: TopTab) => void;
  routeRef: string;
  isPhone: boolean;
}) {
  return (
    <View style={styles.headerBlock}>
      <Crumbs items={isPhone ? w.phoneCrumbs : w.crumbs} phone={isPhone} />

      <View style={[styles.titleRow, isPhone && styles.titleRowPhone]}>
        <Text style={[styles.pageTitle, isPhone && styles.pageTitlePhone]} {...PAGE_TITLE}>
          {w.title}
        </Text>
        <DueChip text={w.due} submitted={s.submitted} phone={isPhone} />
      </View>

      <View style={[styles.metaRow, isPhone && styles.metaRowPhone]}>
        <View style={[styles.metaLeft, isPhone && styles.metaLeftPhone]}>
          <Text style={styles.metaSub}>{w.sub}</Text>
          <View style={styles.kindPill}>
            <Text style={styles.kindPillText}>{w.kind}</Text>
          </View>
        </View>
        <ProgressInline s={s} compact={isPhone} />
      </View>

      <View style={styles.tabsRow} accessibilityRole="tablist">
        {TOP_TABS.map((t) => {
          const active = tab === t;
          const onPress = () => {
            if (t === 'Feedback') openFeedbackRoute(routeRef, w);
            else setTab(t);
          };
          return (
            <Pressable
              key={t}
              style={[styles.topTab, isPhone && styles.topTabPhone]}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}>
              <Text style={[styles.topTabText, isPhone && styles.topTabTextPhone, active && styles.topTabTextActive]}>
                {t}
              </Text>
              {active ? <View style={styles.topTabLine} /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Toast({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <View style={styles.toast} pointerEvents="none" accessibilityLiveRegion="polite">
      <Text style={styles.toastText}>{text}</Text>
    </View>
  );
}

function WorkView({ w, routeRef, persistence }: { w: Work; routeRef: string; persistence?: WorkPersistence }) {
  const s = useWork(w, persistence);
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1100;
  const isPhone = width < 700;
  const isTablet = !isDesktop && !isPhone;
  const [tab, setTab] = useState<TopTab>('My Work');

  const jumpToWork = (workTab: WorkTab) => {
    s.setTab(workTab);
    setTab('My Work');
  };

  return (
    <View style={styles.page}>
      <PageScroll style={styles.page} contentContainerStyle={[styles.scroll, isPhone && styles.scrollPhone]}>
        <View style={styles.container}>
          <WorkspaceHeader w={w} s={s} tab={tab} setTab={setTab} routeRef={routeRef} isPhone={isPhone} />

          {/* Screen 2: Instructions tab */}
          {tab === 'Instructions' ? (
            <View style={[styles.twoCol, !isDesktop && styles.stackCol]}>
              <View style={isDesktop ? styles.instrMainCol : styles.fullCol}>
                <View style={styles.card}>
                  <InstructionsCard w={w} />
                </View>
                <View style={styles.card}>
                  <ResourcesCard w={w} s={s} />
                </View>
              </View>
              <View style={isDesktop ? styles.instrSideCol : styles.fullCol}>
                <View style={styles.card}>
                  <ScenarioTasksCard w={w} onContinue={() => setTab('My Work')} />
                </View>
              </View>
            </View>
          ) : null}

          {/* Screens 3–8: My Work tab */}
          {tab === 'My Work' ? (
            isDesktop ? (
              <View style={styles.threeCol}>
                <View style={styles.colLeft}>
                  <View style={styles.card}>
                    <InstructionsCard w={w} />
                  </View>
                  <View style={styles.card}>
                    <ResourcesCard w={w} s={s} />
                  </View>
                </View>
                <View style={styles.colCenter}>
                  <View style={styles.card}>
                    <WorkEditor w={w} s={s} scanner={<ScannerCard s={s} />} viva={<VivaCard w={w} s={s} />} />
                  </View>
                </View>
                <View style={styles.colRight}>
                  <View style={styles.card}>
                    <ChecklistCard s={s} onOpenSubmit={() => setTab('Submit')} />
                  </View>
                  <View style={styles.card}>
                    <FilesCard w={w} s={s} />
                  </View>
                  <View style={styles.card}>
                    <DetailsCard w={w} s={s} />
                  </View>
                </View>
              </View>
            ) : isTablet ? (
              <View style={styles.stackCol}>
                <View style={styles.tabletTopRow}>
                  <View style={styles.tabletMain}>
                    <View style={styles.card}>
                      <WorkEditor w={w} s={s} scanner={<ScannerCard s={s} />} viva={<VivaCard w={w} s={s} />} />
                    </View>
                  </View>
                  <View style={styles.tabletSide}>
                    <View style={styles.card}>
                      <ChecklistCard s={s} onOpenSubmit={() => setTab('Submit')} />
                    </View>
                    <View style={styles.card}>
                      <FilesCard w={w} s={s} />
                    </View>
                    <View style={styles.card}>
                      <DetailsCard w={w} s={s} />
                    </View>
                  </View>
                </View>
                <View style={styles.card}>
                  <InstructionsCard w={w} />
                </View>
                <View style={styles.card}>
                  <ResourcesCard w={w} s={s} />
                </View>
              </View>
            ) : (
              <View style={styles.stackCol}>
                <View style={styles.card}>
                  <WorkEditor w={w} s={s} phone scanner={<ScannerCard s={s} />} viva={<VivaCard w={w} s={s} />} />
                </View>
                <View style={styles.card}>
                  <ChecklistCard s={s} onOpenSubmit={() => setTab('Submit')} />
                </View>
                <View style={styles.card}>
                  <FilesCard w={w} s={s} />
                </View>
                <View style={styles.card}>
                  <DetailsCard w={w} s={s} />
                </View>
              </View>
            )
          ) : null}

          {/* Screens 9–10: Submit tab (Review your submission → Submission receipt) */}
          {tab === 'Submit' ? (
            isDesktop ? (
              <View style={styles.threeCol}>
                <View style={styles.colLeft}>
                  <View style={styles.card}>
                    <InstructionsCard w={w} />
                  </View>
                  <View style={styles.card}>
                    <ResourcesCard w={w} s={s} />
                  </View>
                </View>
                <View style={styles.colCenter}>
                  <View style={styles.card}>
                    <SubmitCenterCard w={w} s={s} onJumpToWork={jumpToWork} />
                  </View>
                </View>
                <View style={styles.colRight}>
                  <View style={styles.card}>
                    <DetailsCard w={w} s={s} />
                  </View>
                </View>
              </View>
            ) : isTablet ? (
              <View style={styles.stackCol}>
                <View style={styles.tabletTopRow}>
                  <View style={styles.tabletMain}>
                    <View style={styles.card}>
                      <SubmitCenterCard w={w} s={s} onJumpToWork={jumpToWork} />
                    </View>
                  </View>
                  <View style={styles.tabletSide}>
                    <View style={styles.card}>
                      <DetailsCard w={w} s={s} />
                    </View>
                  </View>
                </View>
                <View style={styles.card}>
                  <InstructionsCard w={w} />
                </View>
                <View style={styles.card}>
                  <ResourcesCard w={w} s={s} />
                </View>
              </View>
            ) : (
              <View style={styles.stackCol}>
                <View style={styles.card}>
                  <SubmitCenterCard w={w} s={s} onJumpToWork={jumpToWork} />
                </View>
                <View style={styles.card}>
                  <DetailsCard w={w} s={s} />
                </View>
              </View>
            )
          ) : null}
        </View>
      </PageScroll>
      <Toast text={s.toastText} />
    </View>
  );
}

function LiveAssignmentWork({ id }: { id: string }) {
  const query = useLearnerAssignmentWork(id);
  const mutation = useSubmitLearnerAssignment(id);

  if (query.isPending && !query.data) {
    return (
      <View style={styles.stateWrap}>
        <Loading label="Loading assignment workspace" />
      </View>
    );
  }
  if (query.isError || !query.data) {
    return (
      <View style={styles.stateWrap}>
        <ErrorText message={query.error?.message ?? 'Could not load assignment workspace.'} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }
  return (
    <WorkView
      w={query.data}
      routeRef={id || query.data.id}
      persistence={{
        onSaveDraft: (payload) => mutation.mutateAsync({ ...payload, action: 'save_draft' }),
        onSubmit: (payload) => mutation.mutateAsync({ ...payload, action: 'submit' }),
      }}
    />
  );
}

/** Learner Assignment Workspace (approved Maple-Assignments Screens 2–10 across 1440 / 834 / 390px). */
export default function AssignmentWorkScreen() {
  const mock = useMemo(() => mockData(), []);
  const { id } = useLocalSearchParams<{ id: string }>();
  const ref = String(id ?? 'a5');
  if (!mock) return <LiveAssignmentWork id={ref} />;
  return <WorkView w={mock.learner.assignmentWork} routeRef={ref} />;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: PAGE_BG },
  scroll: { alignItems: 'center', paddingVertical: 18, paddingHorizontal: 24, paddingBottom: 48 },
  scrollPhone: { paddingVertical: 12, paddingHorizontal: 14, paddingBottom: 36 },
  container: { width: '100%', maxWidth: 1320, gap: 18 },
  headerBlock: { gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  titleRowPhone: { flexDirection: 'column', alignItems: 'flex-start', gap: 8 },
  pageTitle: { fontSize: 28, fontWeight: '800', color: INK, letterSpacing: -0.6 },
  pageTitlePhone: { fontSize: 23 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  metaRowPhone: { flexDirection: 'column', alignItems: 'flex-start', gap: 10 },
  metaLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  metaLeftPhone: { gap: 8 },
  metaSub: { fontSize: 13.5, color: BODY, fontWeight: '500' },
  kindPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 7, backgroundColor: '#EAF0F6' },
  kindPillText: { fontSize: 12, fontWeight: '600', color: INK },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 24,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    marginTop: 6,
  },
  topTab: { paddingBottom: 11, position: 'relative' },
  topTabPhone: { flex: 1, alignItems: 'center' },
  topTabText: { fontSize: 13.5, fontWeight: '600', color: MUTED },
  topTabTextPhone: { fontSize: 12.5 },
  topTabTextActive: { color: INK, fontWeight: '700' },
  topTabLine: { position: 'absolute', left: 0, right: 0, bottom: -1, height: 2.5, backgroundColor: NAVY, borderRadius: 2 },
  threeCol: { flexDirection: 'row', alignItems: 'flex-start', gap: 18 },
  colLeft: { width: 288, gap: 16 },
  colCenter: { flex: 1, minWidth: 0, gap: 16 },
  colRight: { width: 296, gap: 16 },
  twoCol: { flexDirection: 'row', alignItems: 'flex-start', gap: 18 },
  instrMainCol: { flex: 1.45, minWidth: 0, gap: 16 },
  instrSideCol: { flex: 1, minWidth: 0, gap: 16 },
  tabletTopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  tabletMain: { flex: 1.45, minWidth: 0, gap: 16 },
  tabletSide: { flex: 1, minWidth: 0, gap: 16 },
  stackCol: { gap: 16 },
  fullCol: { width: '100%', gap: 16 },
  card: {
    padding: 20,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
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
