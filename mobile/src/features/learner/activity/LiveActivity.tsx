/**
 * The activity page in a real build: the learner's own activity from the Go API in the approved design. While it
 * loads, when it cannot be read and when the address names something this page does not draw, it says so plainly.
 */
import { Button, EmptyState, Loading, Screen } from '@/components/ui';

import type { PageTab } from './activity-page';
import { ActivityPage } from './ActivityPage';
import { useLiveActivity } from './useLiveActivity';

interface Props {
  /** The learner's subject as the API names it ("class-49"). */
  readonly subject: string;
  readonly activity: number;
  readonly startTab?: PageTab;
}

export function LiveActivity({ subject, activity, startTab }: Props) {
  const page = useLiveActivity(subject, activity);
  if (page.state === 'loading') return <Loading label="Loading the activity" />;
  if (page.state === 'failed') {
    return (
      <Screen back title="Activity">
        <EmptyState icon="alert" title="This activity could not be loaded" body={page.message} action={<Button label="Try again" variant="secondary" compact onPress={page.retry} />} />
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
  return <ActivityPage key={page.view.ref} view={page.view} actions={page.actions} startTab={startTab} />;
}
