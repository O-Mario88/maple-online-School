import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, Loading } from '@/components/ui';
import { ClassroomView } from '@/features/classroom/ClassroomView';
import { resolveSharedAssets, useSharedClassroom } from '@/features/shared/shared-pages-api';
import { LightOnly } from '@/hooks/use-theme';
import { API_URL } from '@/lib/api/client';
import { mockData } from '@/lib/mock';
import type { MockData } from '@/mock';

type Room = MockData['shared']['classroom'];

function LiveClassroomDesign({ slug }: { slug: string }) {
  const query = useSharedClassroom(slug);
  const room = useMemo(() => (query.data ? (resolveSharedAssets(query.data.room, API_URL) as Room) : null), [query.data]);

  if (query.isPending && !room) {
    return (
      <LightOnly>
        <View style={styles.center}>
          <Loading label="Opening live classroom" />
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
          body="It may have ended. Check your timetable for the next one."
          action={<Button label="Go home" variant="secondary" compact onPress={() => router.replace('/')} />}
        />
      </LightOnly>
    );
  }
  return <ClassroomView room={room} />;
}

/**
 * Inventory 25: the live classroom: teacher on stage, everyone in the class, chat, notes, transcript and work.
 */
export default function ClassroomScreen() {
  const { slug } = useLocalSearchParams<{ slug?: string }>();
  const mock = useMemo(() => mockData(), []);
  const room = mock?.shared.classroom;

  if (!mock || !room) return <LiveClassroomDesign slug={String(slug ?? 'fractions-live')} />;
  if (slug && slug !== room.slug) {
    return (
      <LightOnly>
        <EmptyState
          icon="live"
          title="This class isn't live"
          body="It may have ended. Check your timetable for the next one."
          action={
            <Button
              label="Go home"
              variant="secondary"
              compact
              onPress={() => router.replace('/')}
            />
          }
        />
      </LightOnly>
    );
  }

  return <ClassroomView room={room} />;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
});
