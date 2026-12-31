/**
 * The activity page in a real build: the learner's own activity from the Go API in the approved design. While it
 * loads and when it cannot be read, it says so plainly. A practical, or an Activity of Integration with no tasks,
 * is not drawn in the design's four steps: it is done here in the workspace that takes it today, so a follow-up
 * task of that kind (which is in no list on the subject's page) still opens. A project is not found here.
 */
import { router } from 'expo-router';

import { Button, EmptyState, Loading, Screen } from '@/components/ui';
import { ActivityWorkspace } from '@/features/learner/subjects/ActivityWorkspace';
import { CameraSheet } from '@/features/learner/work/panes/CameraSheet';
import { usePageName } from '@/lib/auth/after-sign-in';
import { useDeviceCopy } from '@/lib/work/device-copy';

import type { PageTab } from './activity-page';
import { ActivityPage } from './ActivityPage';
import { useLiveActivity } from './useLiveActivity';
import { unsentFrom } from './useUnsentWork';

interface Props {
  /** The learner's subject as the API names it ("class-49"). */
  readonly subject: string;
  readonly activity: number;
  readonly startTab?: PageTab;
}

export function LiveActivity({ subject, activity, startTab }: Props) {
  const page = useLiveActivity(subject, activity);
  const copy = useDeviceCopy(`activity.${subject}.${activity}`, unsentFrom);
  usePageName(`/learn/assignments/activity/${subject}/${activity}`, page.state === 'ready' ? page.view.title : undefined);
  // What this learner left unsent here is on the page from the start, so whose it is comes first.
  if (page.state === 'loading' || (page.state === 'ready' && !copy)) return <Loading label="Loading the activity" />;
  if (page.state === 'failed') {
    return (
      <Screen back title="Activity">
        <EmptyState icon="alert" title="This activity could not be loaded" body={page.message} action={<Button label="Try again" variant="secondary" compact onPress={page.retry} />} />
      </Screen>
    );
  }
  if (page.state === 'elsewhere' && page.kind !== 'project') {
    const practical = page.kind === 'practical';
    return (
      <Screen back width="wide">
        <ActivityWorkspace subjectKey={subject} activity={activity} practical={practical} onLeave={() => router.replace(`/learn/subjects/${subject}`)} />
      </Screen>
    );
  }
  if (page.state === 'elsewhere') {
    return (
      <Screen back title="Page not found">
        <EmptyState icon="alert" title="Page not found" body="This page isn’t available." />
      </Screen>
    );
  }
  // Keyed by the activity, so the work being written never carries over from one activity to another.
  return (
    <>
      <ActivityPage key={page.view.ref} view={page.view} actions={page.actions} startTab={startTab} copy={copy ?? undefined} />
      {page.camera ? <CameraSheet visible pages={page.camera.pages} onPage={page.camera.onPage} onClose={page.camera.close} /> : null}
    </>
  );
}
