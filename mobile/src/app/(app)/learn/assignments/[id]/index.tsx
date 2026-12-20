import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PageScroll } from '@/components/shell/PageScroll';
import { Button, ErrorText, Loading } from '@/components/ui';
import {
  useDeleteAssignmentUpload,
  useLearnerAssignmentWork,
  useSubmitLearnerAssignment,
  useUploadAssignmentFile,
} from '@/features/learner/records-api';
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
  SubmitCenterCard,
} from '@/features/learner/work/WorkSide';
import { useWork, type Work, type WorkPersistence, type WorkState, type WorkTab } from '@/features/learner/work/useWork';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';
import { mockData } from '@/lib/mock';

const NAVY = '#2A4A73';
const INK = '#13233A';
const BODY = '#4C607A';
const BORDER = '#DCE5F0';
const PAGE_BG = '#EEF3F9';

type TopTab = 'Instructions' | 'My Work' | 'Submit' | 'Feedback';
const TOP_TABS: readonly { key: TopTab; icon: IconName }[] = [
  { key: 'Instructions', icon: 'doc' },
  { key: 'My Work', icon: 'edit' },
  { key: 'Submit', icon: 'upload' },
  { key: 'Feedback', icon: 'chatBubble' },
];

function openFeedbackRoute(ref: string, w: Work) {
  const target = w.status === 'graded' ? ref : 'm7';
  router.push({ pathname: '/learn/assignments/[id]/feedback', params: { id: target } });
}

function TopBar({
  w,
  s,
  tab,
  setTab,
  routeRef,
  compact,
}: {
  w: Work;
  s: WorkState;
  tab: TopTab;
  setTab: (t: TopTab) => void;
  routeRef: string;
  compact: boolean;
}) {
  return (
    <View style={styles.headerShell}>
      <View style={[styles.headerInner, compact && styles.headerInnerCompact]}>
        <View style={styles.crumbRow}>
          <Crumbs items={compact ? w.phoneCrumbs : w.crumbs} phone={compact} />
        </View>

        <Text style={[styles.pageTitle, compact && styles.pageTitleCompact]} {...PAGE_TITLE}>
          {w.title}
        </Text>

        <View style={[styles.metaRow, compact && styles.metaRowCompact]}>
          <View style={[styles.metaLeft, compact && styles.metaLeftCompact]}>
            <Text style={styles.metaSub}>{w.sub}</Text>
            {!compact ? <View style={styles.vDiv} /> : null}
            <View style={styles.kindPill}>
              <Text style={styles.kindPillText}>{w.kind}</Text>
            </View>
            <DueChip text={w.due} submitted={s.submitted} phone={compact} />
          </View>
          <View style={styles.metaRight}>
            {!compact ? <View style={styles.vDivTall} /> : null}
            <ProgressInline s={s} compact={compact} />
          </View>
        </View>
      </View>

      <View style={styles.tabsStrip}>
        <View style={styles.tabsInner} accessibilityRole="tablist">
          {TOP_TABS.map((t, i) => {
            const active = tab === t.key;
            const onPress = () => {
              if (t.key === 'Feedback') {
                openFeedbackRoute(routeRef, w);
              } else {
                setTab(t.key);
              }
            };
            return (
              <View key={t.key} style={styles.tabWrap}>
                {i > 0 && !active && TOP_TABS[i - 1].key !== tab ? <View style={styles.tabDivider} /> : null}
                <Pressable
                  style={[styles.topTab, active && styles.topTabActive]}
                  onPress={onPress}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}>
                  <Icon name={t.icon} size={15} color={active ? '#FFFFFF' : BODY} />
                  <Text style={[styles.topTabText, active && styles.topTabTextActive]}>{t.key}</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

function DesktopBody({
  w,
  s,
  activeTab,
  onOpenSubmit,
  onJumpToWork,
}: {
  w: Work;
  s: WorkState;
  activeTab: TopTab;
  onOpenSubmit: () => void;
  onJumpToWork: (tab: WorkTab) => void;
}) {
  return (
    <View style={styles.grid}>
      <View style={styles.colLeft}>
        <View style={[styles.card, activeTab === 'Instructions' && styles.cardFocus]}>
          <InstructionsCard w={w} />
        </View>
        <View style={styles.card}>
          <ResourcesCard w={w} s={s} />
        </View>
      </View>

      <View style={styles.colCenter}>
        <View style={[styles.card, (activeTab === 'My Work' || activeTab === 'Submit') && styles.cardFocus]}>
          {activeTab === 'Submit' ? (
            <SubmitCenterCard w={w} s={s} onJumpToWork={onJumpToWork} />
          ) : (
            <WorkEditor w={w} s={s} scanner={<ScannerCard s={s} />} viva={<VivaCard w={w} s={s} />} />
          )}
        </View>
      </View>

      <View style={styles.colRight}>
        <View style={[styles.card, activeTab === 'Submit' && styles.cardFocus]}>
          <ChecklistCard s={s} onOpenSubmit={onOpenSubmit} />
        </View>
        <View style={styles.card}>
          <FilesCard w={w} s={s} onJumpToWork={onJumpToWork} />
        </View>
        <View style={styles.card}>
          <DetailsCard w={w} s={s} />
        </View>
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
  const compact = width < 1080;
  const [tab, setTab] = useState<TopTab>('My Work');

  const jumpToWork = (workTab: WorkTab) => {
    s.setTab(workTab);
    setTab('My Work');
  };

  return (
    <View style={styles.page}>
      <PageScroll style={styles.page} contentContainerStyle={styles.scrollContent}>
        <View style={styles.frame}>
          <TopBar w={w} s={s} tab={tab} setTab={setTab} routeRef={routeRef} compact={compact} />

          <View style={styles.bodyOuter}>
            {!compact ? (
              <DesktopBody w={w} s={s} activeTab={tab} onOpenSubmit={() => setTab('Submit')} onJumpToWork={jumpToWork} />
            ) : (
              <View style={styles.compactBody}>
                {tab === 'Instructions' ? (
                  <>
                    <View style={styles.card}>
                      <InstructionsCard w={w} />
                    </View>
                    <View style={styles.card}>
                      <ResourcesCard w={w} s={s} />
                    </View>
                  </>
                ) : null}

                {tab === 'My Work' ? (
                  <>
                    <View style={styles.card}>
                      <WorkEditor w={w} s={s} phone scanner={<ScannerCard s={s} />} viva={<VivaCard w={w} s={s} />} />
                    </View>
                    <View style={styles.card}>
                      <ChecklistCard s={s} onOpenSubmit={() => setTab('Submit')} />
                    </View>
                    <View style={styles.card}>
                      <FilesCard w={w} s={s} onJumpToWork={jumpToWork} />
                    </View>
                    <View style={styles.card}>
                      <DetailsCard w={w} s={s} />
                    </View>
                  </>
                ) : null}

                {tab === 'Submit' ? (
                  <>
                    <View style={styles.card}>
                      <SubmitCenterCard w={w} s={s} onJumpToWork={jumpToWork} />
                    </View>
                    <View style={styles.card}>
                      <DetailsCard w={w} s={s} />
                    </View>
                  </>
                ) : null}
              </View>
            )}
          </View>
        </View>
      </PageScroll>
      <Toast text={s.toastText} />
    </View>
  );
}

function LiveAssignmentWork({ id }: { id: string }) {
  const query = useLearnerAssignmentWork(id);
  const mutation = useSubmitLearnerAssignment(id);
  const uploadMutation = useUploadAssignmentFile(id);
  const deleteMutation = useDeleteAssignmentUpload(id);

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
        onUploadFile: (input) => uploadMutation.mutateAsync(input),
        onDeleteUpload: (uploadId) => deleteMutation.mutateAsync(uploadId),
      }}
    />
  );
}

/** Learner Assignment Workspace ("Designing a school garden", approved reference design). */
export default function AssignmentWorkScreen() {
  const mock = useMemo(() => mockData(), []);
  const { id } = useLocalSearchParams<{ id: string }>();
  const ref = String(id ?? 'a5');
  if (!mock) return <LiveAssignmentWork id={ref} />;
  return <WorkView w={mock.learner.assignmentWork} routeRef={ref} />;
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
  headerShell: { backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: BORDER },
  headerInner: { paddingHorizontal: 24, paddingTop: 14, paddingBottom: 14, gap: 6 },
  headerInnerCompact: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12 },
  crumbRow: { marginTop: 2 },
  pageTitle: { fontSize: 28, fontWeight: '800', color: INK, letterSpacing: -0.6, marginTop: 2 },
  pageTitleCompact: { fontSize: 22 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 4,
  },
  metaRowCompact: { alignItems: 'flex-start' },
  metaLeft: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  metaLeftCompact: { width: '100%', gap: 8 },
  metaSub: { fontSize: 13.5, color: BODY, fontWeight: '500' },
  vDiv: { width: 1, height: 16, backgroundColor: '#D0DCEB' },
  vDivTall: { width: 1, height: 22, backgroundColor: '#D0DCEB', marginRight: 6 },
  kindPill: { paddingHorizontal: 11, paddingVertical: 4, borderRadius: 6, backgroundColor: '#355680' },
  kindPillText: { fontSize: 12.5, fontWeight: '600', color: '#FFFFFF' },
  metaRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tabsStrip: {
    borderTopWidth: 1,
    borderTopColor: '#E6EEF6',
    backgroundColor: '#F9FBFD',
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  tabsInner: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  tabWrap: { flexDirection: 'row', alignItems: 'center' },
  tabDivider: { width: 1, height: 18, backgroundColor: '#D8E3F0', marginHorizontal: 4 },
  topTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 16,
    height: 36,
    borderRadius: 7,
  },
  topTabActive: { backgroundColor: NAVY },
  topTabText: { fontSize: 13.5, fontWeight: '600', color: INK },
  topTabTextActive: { color: '#FFFFFF' },
  bodyOuter: { padding: 16 },
  grid: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  colLeft: { width: 320, gap: 14 },
  colCenter: { flex: 1, minWidth: 0, gap: 14 },
  colRight: { width: 324, gap: 14 },
  compactBody: { gap: 14 },
  card: {
    padding: 16,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
  cardFocus: { borderColor: '#B8CEE6' },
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
