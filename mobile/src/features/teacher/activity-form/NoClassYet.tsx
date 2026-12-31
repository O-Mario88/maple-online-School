/** The activity form for a teacher whose school has given them no class with a subject. */
import { router } from 'expo-router';

import { Button, EmptyState, Screen } from '@/components/ui';

export function NoClassYet() {
  return (
    <Screen back title="Create activity">
      <EmptyState
        icon="school"
        title="You have no class with a subject yet"
        body="An activity is set for one of your classes, in its subject. Your school gives each class its subject and its teacher in Academic Structure: ask your head teacher or academic office to add yours."
        action={<Button label="See my classes" variant="secondary" compact onPress={() => router.push('/teach/class-spaces')} />}
      />
    </Screen>
  );
}
