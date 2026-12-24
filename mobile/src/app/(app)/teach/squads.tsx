import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { EmptyState, Screen } from '@/components/ui';
import { roomTabOf } from '@/features/teacher/squads/squad-room';
import { tabOf } from '@/features/teacher/squads/squads-page';
import { useSampleSquads } from '@/features/teacher/squads/squads-sample';
import { SquadsPage } from '@/features/teacher/squads/SquadsPage';
import { mockData } from '@/lib/mock';

type Sample = NonNullable<ReturnType<typeof mockData>>;

/** The design build draws the sample: the Senior 1 East Mathematics squads of Edwin's mockups. */
function DesignSquads({ sample, tab, squad }: { sample: Sample; tab?: string; squad?: string }) {
  const { view, actions } = useSampleSquads(sample.teacher.studySquads, squad ?? null);
  return <SquadsPage key={tab} view={view} actions={actions} startTab={tabOf(tab)} startRoomTab={roomTabOf(tab)} />;
}

/** Study Squads, to Edwin's design of 24 December 2026. A real build does not serve it until the Go API is behind it (lib/unbuilt.ts). */
export default function StudySquadsScreen() {
  const mock = useMemo(() => mockData(), []);
  const { tab, squad } = useLocalSearchParams<{ tab?: string; squad?: string }>();
  if (mock) return <DesignSquads sample={mock} tab={tab} squad={squad} />;
  return (
    <Screen back title="Page not found">
      <EmptyState icon="alert" title="Page not found" body="This page isn’t available." />
    </Screen>
  );
}
