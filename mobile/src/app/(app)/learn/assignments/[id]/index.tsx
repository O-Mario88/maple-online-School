import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { MAIN_ID } from '@/components/shell/skip-target';
import { Button, ErrorText, Loading, Type } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import { SetPaperWork } from '@/features/learner/exam/SetPaperWork';
import { unsentDraftFrom } from '@/features/learner/work/useAutosave';
import { useAssignmentWork, useWorkActions } from '@/features/learner/work/work-live';
import { useSampleWork } from '@/features/learner/work/work-sample';
import { WorkspacePage } from '@/features/learner/work/WorkspacePage';
import { usePageName } from '@/lib/auth/after-sign-in';
import { mockData } from '@/lib/mock';
import { useDeviceCopy } from '@/lib/work/device-copy';

type Sample = NonNullable<ReturnType<typeof mockData>>;

function LiveWorkspace({ id }: { id: string }) {
  const { data, error, isFetching, refetch } = useAssignmentWork(id);
  const actions = useWorkActions(id);
  const copy = useDeviceCopy(`assignment.${id}`, unsentDraftFrom);
  usePageName(`/learn/assignments/${id}`, data?.title);
  if (data?.paper) {
    return (
      <View style={styles.state} role="main" nativeID={MAIN_ID}>
        <SetPaperWork work={data} paper={data.paper} />
      </View>
    );
  }
  if (data && copy) return <WorkspacePage key={id} work={data} actions={actions} copy={copy} />;
  return (
    <View style={styles.state} role="main" nativeID={MAIN_ID}>
      {error ? (
        <>
          <Type role="sectionTitle" pageTitle>
            This assignment can’t be opened
          </Type>
          <ErrorText message={error.message} />
          <Button label="Try again" busy={isFetching} onPress={() => void refetch()} />
        </>
      ) : (
        <Loading label="Opening your assignment" />
      )}
    </View>
  );
}

function DesignWorkspace({ sample, steps }: { sample: Sample; steps: boolean }) {
  const { work, actions } = useSampleWork(sample.learner.assignmentWork, steps ? sample.learner.assignmentThinking.garden : null);
  return <WorkspacePage work={work} actions={actions} />;
}

/** The Assignment Workspace: the brief, the learner's own work and handing it in. */
export default function AssignmentWorkspaceScreen() {
  const mock = useMemo(() => mockData(), []);
  const { id, steps } = useLocalSearchParams<{ id: string; steps?: string }>();
  return mock ? <DesignWorkspace sample={mock} steps={steps !== undefined} /> : <LiveWorkspace id={String(id)} />;
}

const styles = StyleSheet.create({
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Space.sm, padding: Space.xl, backgroundColor: Maple.canvas },
});
