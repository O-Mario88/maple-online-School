import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveCommandComms } from '@/features/command/LiveCommandScreens';
import { BroadcastsDesk, BroadcastsPhone } from '@/features/command/views/CommsBroadcasts';

function LiveBroadcasts() {
  return <LiveCommandComms title="Broadcasts" />;
}

/** Maple Command › Communications › Broadcasts (`/(command)/communications/broadcasts`). */
export default function BroadcastsScreen() {
  return <CommandRoute desk={BroadcastsDesk} phone={BroadcastsPhone} live={LiveBroadcasts} title="Broadcasts" subtitle="Targeted messages on every channel" />;
}
