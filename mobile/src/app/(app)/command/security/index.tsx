import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveCommandSecurity } from '@/features/command/LiveCommandScreens';
import { SecurityDesk, SecurityPhone } from '@/features/command/views/SecurityViews';

/** Maple Command › Security: incidents, RLS tenant audit and escalations (`/(command)/security`). */
export default function SecurityScreen() {
  return <CommandRoute desk={SecurityDesk} phone={SecurityPhone} live={LiveCommandSecurity} title="Security" subtitle="Privileged actions, cross-tenant alerts, privacy requests and escalations" />;
}
