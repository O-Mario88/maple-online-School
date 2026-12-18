import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, Loading } from '@/components/ui';
import { ClassroomView } from '@/features/classroom/ClassroomView';
import { useMySwitches } from '@/features/learner/account/account-api';
import { resolveSharedAssets, useSharedClassroom } from '@/features/shared/shared-pages-api';
import { LightOnly } from '@/hooks/use-theme';
import { API_URL } from '@/lib/api/client';
import { mockData } from '@/lib/mock';
import type { MockData } from '@/mock';

type Room = MockData['shared']['classroom'];

function LiveRoomFromApi({ slug }: { slug: string }) {
  const query = useSharedClassroom(slug);
  const switches = useMySwitches();
  const room = useMemo(() => (query.data ? (resolveSharedAssets(query.data.room, API_URL) as Room) : null), [query.data]);

  if (query.isPending && !room) {
    return (
      <LightOnly>
        <View style={styles.center}>
          <Loading label="Opening live room" />
        </View>
      </LightOnly>
    );
  }
  if (query.isError || !room) {
    return (
      <LightOnly>
        <EmptyState
          icon="live"
          title="This class isn't live"
          body="Check your live schedule for the next session."
          action={<Button label="Back to Live Classes" variant="secondary" compact onPress={() => router.replace('/learn/live')} />}
        />
      </LightOnly>
    );
  }
  // Remounted when the learner's switches arrive, so low-data mode decides how the room opens.
  return <ClassroomView key={switches ? 'switches' : 'defaults'} room={room} lowData={switches?.low_data ?? false} />;
}

/**
 * Inventory 25: Learner Live Session Interface (active live lesson or bootcamp).
 */
export default function LiveRoomScreen() {
  const { session } = useLocalSearchParams<{ session?: string }>();
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveRoomFromApi slug={String(session ?? 'p7-maths-revision-bootcamp')} />;
  return <ClassroomView room={mock.shared.classroom} />;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
});
