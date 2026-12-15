import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveCommandSecurity } from '@/features/command/LiveCommandScreens';
import { SupportDesk, SupportPhone } from '@/features/command/views/SupportViews';

function LiveSupport() {
  return <LiveCommandSecurity title="Support & Escalations" />;
}

/** Maple Command › Security › Support & Escalations (`/(command)/security/support`). */
export default function SupportScreen() {
  return <CommandRoute desk={SupportDesk} phone={SupportPhone} live={LiveSupport} title="Support & Escalations" subtitle="Tickets, SLAs and escalations" />;
}
