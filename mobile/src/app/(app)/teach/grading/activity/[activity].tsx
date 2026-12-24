import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { EmptyState, Screen } from '@/components/ui';
import { LiveMarking } from '@/features/teacher/marking/LiveMarking';
import { MarkingPage } from '@/features/teacher/marking/MarkingPage';
import { stageOf, useSampleMarking } from '@/features/teacher/marking/marking-sample';
import { tabOf } from '@/features/teacher/marking/useMarkingPage';
import { mockData } from '@/lib/mock';
import { isServed } from '@/lib/served';

type Sample = NonNullable<ReturnType<typeof mockData>>;

/** This page as lib/unbuilt.ts names it: a real build draws it once it is taken off that list. */
const PAGE = '/teach/grading/activity/[activity]';

/** The design build draws the sample: the class's submissions for "Starting a School Business". */
function DesignMarking({ sample, stage, tab }: { sample: Sample; stage: string | undefined; tab: string | undefined }) {
  const { view, actions } = useSampleMarking(sample.teacher.markingWorkspace, stageOf(stage));
  return <MarkingPage view={view} actions={actions} startTab={tabOf(tab)} />;
}

/**
 * The marking workspace for one activity's submissions, to Edwin's design of 24 December 2026. The design build
 * draws it with the sample; a real build reads the Go API. A real build does not serve the page yet
 * (lib/unbuilt.ts): the follow-up plan, the history and the independence report still wait for the API.
 */
export default function ActivityMarkingScreen() {
  const mock = useMemo(() => mockData(), []);
  const { activity, stage, tab, learner } = useLocalSearchParams<{ activity: string; stage?: string; tab?: string; learner?: string }>();
  if (mock) return <DesignMarking sample={mock} stage={stage} tab={tab} />;
  const id = Number(activity);
  if (!isServed(PAGE) || !Number.isInteger(id) || id <= 0) {
    return (
      <Screen back title="Page not found">
        <EmptyState icon="alert" title="Page not found" body="This page isn’t available." />
      </Screen>
    );
  }
  return <LiveMarking activity={id} learner={learner} startTab={tabOf(tab)} />;
}
