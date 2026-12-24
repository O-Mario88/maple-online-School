import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { EmptyState, Screen } from '@/components/ui';
import type { PageTab } from '@/features/learner/activity/activity-page';
import { stageOf, useSampleActivity } from '@/features/learner/activity/activity-sample';
import { ActivityPage } from '@/features/learner/activity/ActivityPage';
import { mockData } from '@/lib/mock';

type Sample = NonNullable<ReturnType<typeof mockData>>;

const TABS: readonly PageTab[] = ['activity', 'part2', 'discussion', 'results', 'followup'];
const tabOf = (text: string | undefined): PageTab | undefined => TABS.find((t) => t === text);

/** The design build draws the sample; `stage` puts it where each of the design's mockups shows it. */
function DesignActivity({ sample, stage, tab }: { sample: Sample; stage: string | undefined; tab: PageTab | undefined }) {
  const { view, actions } = useSampleActivity(sample.learner.activityPage, stageOf(stage));
  return <ActivityPage view={view} actions={actions} startTab={tab} />;
}

/**
 * The real build has no data for this page yet: the Go API does not carry the situation's table, the step-by-step
 * work or the second part's own questions. Until it does the route is held (src/lib/unbuilt.ts) and nothing in a
 * real build links to it; an activity opens from the assignments list in the workspace that works today.
 */
function LiveActivity() {
  return (
    <Screen back title="Page not found">
      <EmptyState icon="alert" title="Page not found" body="This page isn’t available." />
    </Screen>
  );
}

/** A learner's activity: the situation, their work in four steps, the second part, the discussion, results and follow-up. */
export default function LearnerActivityScreen() {
  const mock = useMemo(() => mockData(), []);
  const { stage, tab } = useLocalSearchParams<{ subject: string; activity: string; stage?: string; tab?: string }>();
  return mock ? <DesignActivity sample={mock} stage={stage} tab={tabOf(tab)} /> : <LiveActivity />;
}
