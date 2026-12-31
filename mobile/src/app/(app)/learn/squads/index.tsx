import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { adaptSquadRoom, useLearnerSquads } from '@/features/learner/records-api';
import { useAskToJoin } from '@/features/learner/squad/invitations';
import { LiveSquadRoom } from '@/features/learner/squad/LiveSquadRoom';
import { NoSquadYet } from '@/features/learner/squad/SquadDiscover';
import { SquadRoom } from '@/features/learner/squad/SquadRoom';
import { mockData } from '@/lib/mock';

function LiveSquadsIndex() {
  const query = useLearnerSquads();
  const ask = useAskToJoin();
  const adapted = useMemo(() => (query.data ? adaptSquadRoom(query.data) : null), [query.data]);

  if (query.isPending && !adapted) return <View style={styles.stateWrap}><Loading label="Loading study squads" /></View>;
  if (query.isError || !adapted) {
    return (
      <View style={styles.stateWrap}>
        <ErrorText message={query.error?.message ?? 'Could not load study squads.'} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }
  const first = adapted.room.squads?.[0];
  if (!first) return <NoSquadYet squads={adapted.room.discover} ask={ask} />;
  return <LiveSquadRoom key={first.id} room={adapted.room} squad={first} avatar={adapted.avatar} />;
}

/** The learner's study squads: opens on their first squad. */
export default function SquadsScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveSquadsIndex />;
  const room = mock.learner.squadRoom;
  return <SquadRoom key={room.squads[0].id} room={room} squad={room.squads[0]} avatar={mock.learner.dashboard.avatar} />;
}

const styles = StyleSheet.create({
  stateWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12, backgroundColor: Maple.blueSoft },
});
