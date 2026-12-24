import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { EmptyState, Screen } from '@/components/ui';
import { MarkingPage } from '@/features/teacher/marking/MarkingPage';
import { stageOf, useSampleMarking } from '@/features/teacher/marking/marking-sample';
import { tabOf } from '@/features/teacher/marking/useMarkingPage';
import { mockData } from '@/lib/mock';

type Sample = NonNullable<ReturnType<typeof mockData>>;

/** The design build draws the sample: the class's submissions for "Starting a School Business". */
function DesignMarking({ sample, stage, tab }: { sample: Sample; stage: string | undefined; tab: string | undefined }) {
  const { view, actions } = useSampleMarking(sample.teacher.markingWorkspace, stageOf(stage));
  return <MarkingPage view={view} actions={actions} startTab={tabOf(tab)} />;
}

/**
 * The marking workspace for one activity's submissions, to Edwin's design of 24 December 2026. The design build
 * draws it with the sample; a real build does not serve it until it reads the Go API (lib/unbuilt.ts).
 */
export default function ActivityMarkingScreen() {
  const mock = useMemo(() => mockData(), []);
  const { stage, tab } = useLocalSearchParams<{ activity: string; stage?: string; tab?: string }>();
  if (mock) return <DesignMarking sample={mock} stage={stage} tab={tab} />;
  return (
    <Screen back title="Page not found">
      <EmptyState icon="alert" title="Page not found" body="This page isn’t available." />
    </Screen>
  );
}
