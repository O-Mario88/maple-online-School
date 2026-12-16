import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveMessages } from '@/features/command/comms/LiveMessages';
import { MessagesDesk, MessagesPhone } from '@/features/command/views/CommsMessages';

/** Maple Command › Communications › Messages (`/(command)/communications`). */
export default function CommunicationsScreen() {
  return <CommandRoute desk={MessagesDesk} phone={MessagesPhone} live={LiveMessages} title="Communications" subtitle="Conversations across Maple" />;
}
