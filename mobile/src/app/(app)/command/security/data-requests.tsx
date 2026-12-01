import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveCommandSecurity } from '@/features/command/LiveCommandScreens';
import { DataRequestsDesk, DataRequestsPhone } from '@/features/command/views/DataRequestViews';

function LiveDataRequests() {
  return <LiveCommandSecurity title="Data Requests" />;
}

/** Maple Command › Security › Data Requests Management (`/(command)/security/data-requests`). */
export default function DataRequestsScreen() {
  return <CommandRoute desk={DataRequestsDesk} phone={DataRequestsPhone} live={LiveDataRequests} title="Data Requests" subtitle="Privacy requests: export, access, correction and deletion" />;
}
