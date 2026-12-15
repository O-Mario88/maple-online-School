import type { Picture } from '@/components/picture';
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { NoSquad, SquadRoom } from '@/features/learner/squad/SquadRoom';
import { resolveLearnerAssets, useLearnerWorkspace } from '@/features/learner/workspace/learner-workspace-api';
import { API_URL } from '@/lib/api/client';
import { mockData } from '@/lib/mock';
import type { MockData } from '@/mock';

type Room = MockData['learner']['squadRoom'];

function LiveSquadDetail({ id }: { id: string }) {
  const query = useLearnerWorkspace('squads');
  const adapted = useMemo(() => {
    if (!query.data) return null;
    const room = resolveLearnerAssets(query.data.section, API_URL) as Room;
    const avatar = resolveLearnerAssets(query.data.avatar, API_URL) as Picture;
    return { room, avatar };
  }, [query.data]);

  if (query.isPending && !adapted) return <View style={styles.stateWrap}><Loading label="Loading study squad" /></View>;
  if (query.isError || !adapted) {
    return (
      <View style={styles.stateWrap}>
        <ErrorText message={query.error?.message ?? 'Could not load study squad.'} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }
  const squad = adapted.room.squads?.find((q) => q.id === id) ?? adapted.room.squads?.[0];
  if (!squad) return <NoSquad />;
  return <SquadRoom key={squad.id} room={adapted.room} squad={squad} avatar={adapted.avatar} />;
}

/** One study squad's room, by its id. */
export default function SquadScreen() {
  const mock = useMemo(() => mockData(), []);
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!mock) return <LiveSquadDetail id={String(id ?? '')} />;
  const room = mock.learner.squadRoom;
  const squad = room.squads.find((q) => q.id === id);
  if (!squad) return <NoSquad />;
  return <SquadRoom key={squad.id} room={room} squad={squad} avatar={mock.learner.dashboard.avatar} />;
}

const styles = StyleSheet.create({
  stateWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12, backgroundColor: Maple.blueSoft },
});
