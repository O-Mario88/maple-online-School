/** What a live room's address shows on a real build: a class opens its own room from Live Classes, for those enrolled in it. */
import { router } from 'expo-router';

import { Button, EmptyState } from '@/components/ui';
import { LightOnly } from '@/hooks/use-theme';

export function NoLiveClass({ learner = false }: { learner?: boolean }) {
  return (
    <LightOnly>
      <EmptyState
        icon="live"
        title="This class isn't live"
        body={learner ? 'Check your live schedule for the next session.' : 'It may have ended. Check your timetable for the next one.'}
        action={
          learner ? (
            <Button label="Back to Live Classes" variant="secondary" compact onPress={() => router.replace('/learn/live')} />
          ) : (
            <Button label="Go home" variant="secondary" compact onPress={() => router.replace('/')} />
          )
        }
      />
    </LightOnly>
  );
}
