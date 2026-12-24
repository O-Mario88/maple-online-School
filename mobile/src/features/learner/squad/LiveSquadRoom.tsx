import type { Picture } from '@/components/picture';
import { useSquadLive } from '@/features/learner/records-api';

import { SquadRoom } from './SquadRoom';
import type { Room, Squad } from './useSquad';

type Props = { room: Room; squad: Squad; avatar?: Picture };

/**
 * The squad room in the real app: the design's room, with Send, a ticked task and Report a problem going to the API.
 * The API's tasks carry their record's id beside the id the page draws.
 */
export function LiveSquadRoom({ room, squad, avatar }: Props) {
  const live = useSquadLive(squad.id, squad.tasks);
  return <SquadRoom room={room} squad={squad} avatar={avatar} live={live} />;
}
