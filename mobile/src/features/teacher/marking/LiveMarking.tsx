/**
 * The marking workspace in a real build: the class's submissions for one activity from the Go API in the approved
 * design. While it loads and when it cannot be read, it says so plainly. Work the workspace does not mark (a
 * project, a practical, or work assessed by level alone) is sent to the screen that marks it today.
 */
import { type Href, router } from 'expo-router';

import { Button, EmptyState, Loading, Screen } from '@/components/ui';

import { MarkingPage } from './MarkingPage';
import { useLiveMarking } from './useLiveMarking';
import type { WorkTab } from './useMarkingPage';

/** Where activities are marked today, for the kinds this page does not take. */
const MARKED_ELSEWHERE = '/teach/grading?tab=activities' as Href;

interface Props {
  readonly activity: number;
  /** The learner to open on, when the address names one. */
  readonly learner?: string;
  readonly startTab?: WorkTab;
}

export function LiveMarking({ activity, learner, startTab }: Props) {
  const page = useLiveMarking(activity, learner);
  if (page.state === 'loading') return <Loading label="Loading the submissions" />;
  if (page.state === 'failed') {
    return (
      <Screen back title="Marking">
        <EmptyState icon="alert" title="These submissions could not be loaded" body={page.message} action={<Button label="Try again" variant="secondary" compact onPress={page.retry} />} />
      </Screen>
    );
  }
  if (page.state === 'elsewhere') {
    return (
      <Screen back title="Marking">
        <EmptyState icon="info" title="This work is marked on the grading page" body="This page marks Activities of Integration that carry marks." action={<Button label="Open grading" variant="secondary" compact onPress={() => router.replace(MARKED_ELSEWHERE)} />} />
      </Screen>
    );
  }
  return <MarkingPage view={page.view} actions={page.actions} startTab={startTab} />;
}
