import { router, useLocalSearchParams } from 'expo-router';

import { Button, Screen, Type } from '@/components/ui';
import { SubjectPageScreen } from '@/features/learner/subjects/SubjectPage';

const KEY = /^(?:(class|subject)-[1-9]\d{0,17}|[a-z0-9]+(?:-[a-z0-9]+)*)$/;

/** One subject of the Subject Library, by its key (class-12, subject-5) or canonical subject slug (mathematics, biology). */
export default function SubjectScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  if (typeof key !== 'string' || !KEY.test(key)) {
    return (
      <Screen title="Subject not found" width="wide">
        <Type role="body">{"That address isn't one of your subjects."}</Type>
        <Button label="Back to Subjects" variant="secondary" onPress={() => router.replace('/learn/subjects')} />
      </Screen>
    );
  }
  return <SubjectPageScreen key={key} subjectKey={key} />;
}
