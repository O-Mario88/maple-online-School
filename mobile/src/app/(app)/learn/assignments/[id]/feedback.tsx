import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { MAIN_ID } from '@/components/shell/skip-target';
import { Button, ErrorText, Loading, Type } from '@/components/ui';
import { Maple, Space, TypeScale } from '@/constants/maple';
import { MarkedError, useMarkedActions, useMarkedWork } from '@/features/learner/feedback/marked-live';
import { useSampleMarked } from '@/features/learner/feedback/marked-sample';
import { MarkedPage } from '@/features/learner/feedback/MarkedPage';
import { mockData } from '@/lib/mock';

type Sample = NonNullable<ReturnType<typeof mockData>>;

function LiveMarked({ id }: { id: string }) {
  const { data, error, isFetching, refetch } = useMarkedWork(id);
  const actions = useMarkedActions(id, data);
  if (data) return <MarkedPage key={id} work={data} actions={actions} />;
  const waiting = error instanceof MarkedError && error.waiting;
  return (
    <View style={styles.state} role="main" nativeID={MAIN_ID}>
      {waiting ? (
        <>
          <Type role="sectionTitle" pageTitle>
            Not marked yet
          </Type>
          <Text style={styles.text}>Your teacher hasn’t marked this yet. Their marks and feedback appear here once they do.</Text>
          <Button label="Open the assignment" onPress={() => router.replace({ pathname: '/learn/assignments/[id]', params: { id } })} />
        </>
      ) : error ? (
        <>
          <Type role="sectionTitle" pageTitle>
            This feedback can’t be opened
          </Type>
          <ErrorText message={error.message} />
          <Button label="Try again" busy={isFetching} onPress={() => void refetch()} />
        </>
      ) : (
        <Loading label="Opening your feedback" />
      )}
    </View>
  );
}

function DesignMarked({ sample, steps }: { sample: Sample; steps: boolean }) {
  const { work, actions } = useSampleMarked(sample.learner.assignmentFeedback, steps ? sample.learner.assignmentThinking.forces : null);
  return <MarkedPage work={work} actions={actions} />;
}

/** A learner's marked assignment: the mark, the teacher's feedback and what to do next. */
export default function MarkedAssignmentScreen() {
  const mock = useMemo(() => mockData(), []);
  const { id, steps } = useLocalSearchParams<{ id: string; steps?: string }>();
  return mock ? <DesignMarked sample={mock} steps={steps !== undefined} /> : <LiveMarked id={String(id)} />;
}

const styles = StyleSheet.create({
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Space.sm, padding: Space.xl, backgroundColor: Maple.canvas },
  text: { ...TypeScale.body, maxWidth: 420, textAlign: 'center', color: Maple.body },
});
