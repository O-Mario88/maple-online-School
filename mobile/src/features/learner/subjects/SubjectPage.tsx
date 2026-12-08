/**
 * One subject of the Subject Library on its own dedicated Workspace (/learn/subjects/[key]):
 * the subject's tabs, its curriculum tree and its resources. A book, notes or file opens in the reader.
 */
import { router } from 'expo-router';

import { Button, ErrorText, Loading, Screen } from '@/components/ui';

import { resolveSubjectKey } from './subject-nav';
import { useSubjectLibrary, useSubjectPage } from './subjects-api';
import { SubjectWorkspace } from './SubjectWorkspace';

const API_KEY = /^(class|subject)-[1-9]\d{0,17}$/;

export function SubjectPageScreen({ subjectKey }: { subjectKey: string }) {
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
    return (
      <Screen title="Subject" back width="wide">
        <ErrorText message={page.error.message} />
        <Button label="Back to Subjects" variant="secondary" onPress={() => router.replace('/learn/subjects')} />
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
