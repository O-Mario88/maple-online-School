import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { EmptyState, Screen } from '@/components/ui';
import { tabOf } from '@/features/teacher/squads/squads-page';
import { useSampleSquads } from '@/features/teacher/squads/squads-sample';
import { SquadsPage } from '@/features/teacher/squads/SquadsPage';
import { mockData } from '@/lib/mock';

type Sample = NonNullable<ReturnType<typeof mockData>>;

/** The design build draws the sample: the Senior 1 East Mathematics squads of Edwin's mockups. */
function DesignSquads({ sample, tab }: { sample: Sample; tab: string | undefined }) {
  const { view, actions } = useSampleSquads(sample.teacher.studySquads);
  return <SquadsPage key={tab} view={view} actions={actions} startTab={tabOf(tab)} />;
}

/** Study Squads, to Edwin's design of 24 December 2026. A real build does not serve it until the Go API is behind it (lib/unbuilt.ts). */
export default function StudySquadsScreen() {
  const mock = useMemo(() => mockData(), []);
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  if (mock) return <DesignSquads sample={mock} tab={tab} />;
  return (
    <Screen back title="Page not found">
      <EmptyState icon="alert" title="Page not found" body="This page isn’t available." />
    </Screen>
  );
}
