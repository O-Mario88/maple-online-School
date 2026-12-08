/**
 * One subject of the Subject Library on its own dedicated Workspace (/learn/subjects/[key]):
 * Opens the integrated Subject Resources Hub (Reference Image 2) by default — All Terms, All Topics,
 * All Resources — and opens Reference Image 1 (Spacious A4 Reading Workspace) whenever a learner
 * selects a digital book, class notes, or topic notes.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, Screen } from '@/components/ui';
import { Space } from '@/constants/maple';

import { resolveSubjectKey } from './subject-nav';
import { openResource, useSubjectLibrary, useSubjectPage } from './subjects-api';
import { SubjectWorkspace } from './SubjectWorkspace';

const API_KEY = /^(class|subject)-[1-9]\d{0,17}$/;

export function SubjectPageScreen({ subjectKey }: { subjectKey: string }) {
  const params = useLocalSearchParams<{ read?: string; book?: string; bookTitle?: string }>();
  const library = useSubjectLibrary();
  const isApiKey = API_KEY.test(subjectKey);
  const resolvedKey = isApiKey
    ? subjectKey
    : (resolveSubjectKey(subjectKey, library.data?.subjects ?? []) ?? subjectKey);
  const page = useSubjectPage(resolvedKey, isApiKey || !library.isPending);

  if ((!isApiKey && library.isPending) || page.isPending) {
    return <Loading label="Loading the subject" />;
  }

  if (page.isError) {
    const bookId =
      (typeof params.read === 'string' && params.read ? params.read : null) ??
      (typeof params.book === 'string' && params.book ? params.book : null);
    const bookTitle =
      typeof params.bookTitle === 'string' && params.bookTitle ? params.bookTitle : 'this book';
    return (
      <Screen title="Subject" back width="wide">
        <ErrorText message={page.error.message} />
        <View style={st.actions}>
          {bookId ? (
            <Button
              label={`Read ${bookTitle}`}
              icon="book"
              onPress={() => openResource({ kind: 'item', id: bookId })}
            />
          ) : null}
          <Button
            label="Back to Subjects"
            variant="secondary"
            onPress={() => router.replace('/learn/subjects')}
          />
        </View>
      </Screen>
    );
  }

  return (
    <SubjectWorkspace
      page={page.data}
      curriculum={library.data?.context.curriculum ?? ''}
    />
  );
}

const st = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
});
