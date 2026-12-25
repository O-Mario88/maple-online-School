import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { adaptSquadRoom, useLearnerSquads } from '@/features/learner/records-api';
import { LiveSquadRoom } from '@/features/learner/squad/LiveSquadRoom';
import { NoSquad, SquadRoom } from '@/features/learner/squad/SquadRoom';
import { mockData } from '@/lib/mock';

function LiveSquadDetail({ id }: { id: string }) {
  const query = useLearnerSquads();
  const adapted = useMemo(() => (query.data ? adaptSquadRoom(query.data) : null), [query.data]);

  if (query.isPending && !adapted) return <View style={styles.stateWrap}><Loading label="Loading study squad" /></View>;
  if (query.isError || !adapted) {
    return (
      <View style={styles.stateWrap}>
        <ErrorText message={query.error?.message ?? 'Could not load study squad.'} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }
  // As in the design: a squad the learner isn't in is one we couldn't find.
  const squad = adapted.room.squads?.find((q) => q.id === id);
  if (!squad) return <NoSquad />;
  return <LiveSquadRoom key={squad.id} room={adapted.room} squad={squad} avatar={adapted.avatar} />;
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
