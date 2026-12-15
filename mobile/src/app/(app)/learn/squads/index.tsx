import type { Picture } from '@/components/picture';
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

function LiveSquadsIndex() {
  const query = useLearnerWorkspace('squads');
  const adapted = useMemo(() => {
    if (!query.data) return null;
    const room = resolveLearnerAssets(query.data.section, API_URL) as Room;
    const avatar = resolveLearnerAssets(query.data.avatar, API_URL) as Picture;
    return { room, avatar };
  }, [query.data]);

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
  if (!first) return <NoSquad />;
  return <SquadRoom key={first.id} room={adapted.room} squad={first} avatar={adapted.avatar} />;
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
