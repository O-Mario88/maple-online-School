import { LiveBroadcasts } from '@/features/command/comms/LiveBroadcasts';
import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { BroadcastsDesk, BroadcastsPhone } from '@/features/command/views/CommsBroadcasts';

/** Maple Command › Communications › Broadcasts (`/(command)/communications/broadcasts`). */
export default function BroadcastsScreen() {
  return <CommandRoute desk={BroadcastsDesk} phone={BroadcastsPhone} live={LiveBroadcasts} title="Broadcasts" subtitle="Targeted messages on every channel" />;
}
