import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { LiveSquads } from '@/features/teacher/squads/LiveSquads';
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

/** Study Squads, to Edwin's design of 24 December 2026. A real build reads the Go API, and does not serve it until its screens are approved (lib/unbuilt.ts). */
export default function StudySquadsScreen() {
  const mock = useMemo(() => mockData(), []);
  const { tab, squad } = useLocalSearchParams<{ tab?: string; squad?: string }>();
  if (mock) return <DesignSquads sample={mock} tab={tab} squad={squad} />;
  return <LiveSquads squad={/^\d+$/.test(squad ?? '') ? Number(squad) : null} tab={tab} />;
}
