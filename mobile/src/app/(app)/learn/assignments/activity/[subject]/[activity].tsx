import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { EmptyState, Screen } from '@/components/ui';
import type { PageTab } from '@/features/learner/activity/activity-page';
import { stageOf, useSampleActivity } from '@/features/learner/activity/activity-sample';
import { ActivityPage } from '@/features/learner/activity/ActivityPage';
import { LiveActivity } from '@/features/learner/activity/LiveActivity';
import { mockData } from '@/lib/mock';
import { isServed } from '@/lib/served';

type Sample = NonNullable<ReturnType<typeof mockData>>;

/** This route as the held list names it. */
const HERE = '/learn/assignments/activity/[subject]/[activity]';
const TABS: readonly PageTab[] = ['activity', 'part2', 'discussion', 'results', 'followup'];
const tabOf = (text: string | undefined): PageTab | undefined => TABS.find((t) => t === text);

/** The design build draws the sample; `stage` puts it where each of the design's mockups shows it. */
function DesignActivity({ sample, stage, tab }: { sample: Sample; stage: string | undefined; tab: PageTab | undefined }) {
  const { view, actions } = useSampleActivity(sample.learner.activityPage, stageOf(stage));
  return <ActivityPage view={view} actions={actions} startTab={tab} />;
}

/** A real build serves the page only once it is off the held list (src/lib/unbuilt.ts); until then, and for an address that names no activity, it is not found. */
function NotFound() {
  return (
    <Screen back title="Page not found">
      <EmptyState icon="alert" title="Page not found" body="This page isn’t available." />
    </Screen>
  );
}

/** A learner's activity: the situation, their work in four steps, the second part, the discussion, results and follow-up. */
export default function LearnerActivityScreen() {
  const mock = useMemo(() => mockData(), []);
  const { subject, activity, stage, tab } = useLocalSearchParams<{ subject: string; activity: string; stage?: string; tab?: string }>();
  if (mock) return <DesignActivity sample={mock} stage={stage} tab={tabOf(tab)} />;
  const id = /^[1-9]\d*$/.test(activity ?? '') ? Number(activity) : null;
  if (!subject || id === null || !isServed(HERE)) return <NotFound />;
  return <LiveActivity subject={subject} activity={id} startTab={tabOf(tab)} />;
}
