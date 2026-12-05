/**
 * One subject of the Subject Library on its own page (/learn/subjects/[key]): where a subject opens on a
 * phone, or from a link. It shows the same subject panel as the library's middle column on a desk, with
 * Continue Learning and the subject's topics under it. A subject the learner doesn't have is not found.
 */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, Loading, Screen, Tap, Type } from '@/components/ui';
import { IconSize, Maple, Space } from '@/constants/maple';
import { usePracticePapers } from '@/lib/learning/queries';

import { SubjectPanel } from './SubjectPanel';
import { SubjectSide } from './SubjectSide';
import { useSubjectLibrary, useSubjectPage } from './subjects-api';

function backToLibrary() {
  if (router.canGoBack()) router.back();
  else router.replace('/learn/subjects');
}

export function SubjectPageScreen({ subjectKey }: { subjectKey: string }) {
  const page = useSubjectPage(subjectKey);
  const library = useSubjectLibrary();
  const papers = usePracticePapers();
  if (page.isPending) return <Loading label="Loading the subject" />;
  if (page.isError) {
    return (
      <Screen title="Subject" back width="wide">
        <ErrorText message={page.error.message} />
        <Button label="Back to Subjects" variant="secondary" onPress={() => router.replace('/learn/subjects')} />
      </Screen>
    );
  }
  const index = { list: papers.data ?? [], pending: papers.isPending, error: papers.error ? papers.error.message : null };
  return (
    <Screen width="wide">
      <View style={st.backRow}>
        <Tap role="link" label="Back to Subjects" onPress={backToLibrary} style={st.back}>
          <Icon name="chevronLeft" size={IconSize.inline} color={Maple.blueText} />
          <Type role="label">Back to Subjects</Type>
        </Tap>
      </View>
      <SubjectPanel subject={page.data.subject} curriculum={library.data?.context.curriculum ?? ''} papers={index} />
      <SubjectSide subject={page.data.subject} />
    </Screen>
  );
}

const st = StyleSheet.create({
  backRow: { flexDirection: 'row' },
  back: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, paddingVertical: Space.xxs },
});
