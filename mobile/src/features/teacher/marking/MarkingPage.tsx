/**
 * The teacher's marking workspace, to Edwin's design of 24 December 2026: the class's submissions on the left, the
 * open learner's work in the middle, and its assessment and the learner's independence on the right. One component
 * draws the sample in the design build and the Go API's answer in the real one.
 */
import { type ComponentRef, type ReactNode, useRef } from 'react';
import { type ScrollView, StyleSheet, View } from 'react-native';

import { ScrollHost, useNextInSight } from '@/components/shell/bring-into-view';
import { PageScroll } from '@/components/shell/PageScroll';
import { Maple, Space } from '@/constants/maple';
import { useWindowDimensions } from '@/lib/window-size';

import { Problem, ProblemContext } from './marking-parts';

import { AssessmentCard } from './AssessmentCard';
import { MarkingDrawers } from './MarkingDrawers';
import { MarkingHead } from './MarkingHead';
import type { MarkingActions, MarkingView } from './marking-page';
import { QueueCard } from './QueueCard';
import { FollowUpCard, ImprovementCard, IndependenceCard, RecommendationCard } from './SideCards';
import { SubmissionCard } from './SubmissionCard';
import { useMarkingPage, type WorkTab } from './useMarkingPage';

/** Three columns from this width; under it the queue stands beside the work with its assessment below. */
const THREE_COLUMNS = 1240;
/** Under this width everything is one column. */
const ONE_COLUMN = 800;
const PHONE = 640;
/** The hero's drawing needs this much width to sit clear of the work's facts. */
const DRAWN = 1100;

interface MarkingPageProps {
  readonly view: MarkingView;
  readonly actions: MarkingActions;
  /** The tab to open on, when the address names one. */
  readonly startTab?: WorkTab;
}

interface OpenLearnerProps {
  readonly learner: string;
  /** Their work has been read. Until then the page is too short to scroll to them. */
  readonly arrived: boolean;
  readonly follow: boolean;
  readonly children: ReactNode;
}

/** Marking one learner opens the next: where the assessment sits under the work, the page goes up to the new name. */
function OpenLearner({ learner, arrived, follow, children }: OpenLearnerProps) {
  const place = useNextInSight(learner, arrived, follow);
  return (
    <View ref={place} collapsable={false}>
      {children}
    </View>
  );
}

export function MarkingPage({ view, actions, startTab }: MarkingPageProps) {
  const { width } = useWindowDimensions();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const s = useMarkingPage(view, actions, startTab);
  const phone = width < PHONE;
  const three = width >= THREE_COLUMNS;
  const one = width < ONE_COLUMN;
  const work = view.open;
  const middle = work ? (
    <>
      <OpenLearner learner={work.row.id} arrived={work.submission !== null} follow={!three}>
        <SubmissionCard s={s} work={work} phone={phone} />
      </OpenLearner>
      <FollowUpCard s={s} work={work} />
      {work.improvement ? <ImprovementCard s={s} results={work.improvement} decision={work.decision} /> : null}
    </>
  ) : null;
  const right = work ? (
    <>
      <AssessmentCard s={s} work={work} />
      {work.independence && work.submission ? <IndependenceCard s={s} seen={work.independence} /> : null}
      {work.submission ? <RecommendationCard s={s} work={work} /> : null}
    </>
  ) : null;
  return (
    <ScrollHost.Provider value={scroll}>
      <PageScroll ref={scroll} style={styles.page} contentContainerStyle={[styles.content, phone && styles.contentPhone]} keyboardShouldPersistTaps="handled">
        <MarkingHead view={view} phone={phone} drawn={width >= DRAWN} stacked={one} onGuide={() => s.setDrawer({ kind: 'guide' })} onExport={actions.exportResults} onResults={actions.openResults ?? null} />
        {s.drawer === null ? <Problem says={s.problem} /> : null}
        {three ? (
          <View style={styles.columns}>
            <View style={styles.queue}>
              <QueueCard s={s} />
            </View>
            <View style={styles.middle}>{middle}</View>
            <View style={styles.right}>{right}</View>
          </View>
        ) : one ? (
          <View style={styles.stack}>
            <QueueCard s={s} folds />
            {middle}
            {right}
          </View>
        ) : (
          <View style={styles.columns}>
            <View style={styles.queueNarrow}>
              <QueueCard s={s} />
            </View>
            <View style={styles.rest}>
              {middle}
              {right}
            </View>
          </View>
        )}
        <ProblemContext.Provider value={s.problem}>
          <MarkingDrawers s={s} />
        </ProblemContext.Provider>
      </PageScroll>
    </ScrollHost.Provider>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Maple.canvas },
  content: { width: '100%', maxWidth: 1480, alignSelf: 'center', paddingHorizontal: Space.xl, paddingTop: Space.xs, paddingBottom: Space.xxxl, gap: Space.md },
  contentPhone: { paddingHorizontal: Space.md },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  queue: { flex: 9, minWidth: 0 },
  middle: { flex: 16, minWidth: 0, gap: Space.md },
  right: { flex: 13, minWidth: 0, gap: Space.md },
  queueNarrow: { width: 296 },
  rest: { flex: 1, minWidth: 0, gap: Space.md },
  stack: { gap: Space.md },
});
