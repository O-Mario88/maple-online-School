/** The Study Squads page in a real build: the classes' squads from the Go API in the approved design. */
import { Button, EmptyState, Loading, Screen } from '@/components/ui';

import { roomTabOf } from './squad-room';
import { tabOf } from './squads-page';
import { SquadsPage } from './SquadsPage';
import { useLiveSquads } from './useLiveSquads';

interface Props {
  /** The squad to open on, when the address names one. */
  readonly squad: number | null;
  readonly tab?: string;
  /** The squad to plan a session for at once. */
  readonly plan?: number | null;
}

export function LiveSquads({ squad, tab, plan = null }: Props) {
  const page = useLiveSquads(squad, plan);
  if (page.state === 'loading') return <Loading label="Loading your study squads" />;
  if (page.state === 'failed') {
    return (
      <Screen back title="Study Squads">
        <EmptyState icon="alert" title="Your study squads could not be loaded" body={page.message} action={<Button label="Try again" variant="secondary" compact onPress={page.retry} />} />
      </Screen>
    );
  }
  return <SquadsPage key={`${tab}:${plan}`} view={page.view} actions={page.actions} startTab={tabOf(tab)} startRoomTab={roomTabOf(tab)} plan={plan === null ? null : String(plan)} />;
}
