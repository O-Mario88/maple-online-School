import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveDataRequests } from '@/features/command/security/LiveDataRequests';
import { DataRequestsDesk, DataRequestsPhone } from '@/features/command/views/DataRequestViews';

/** Maple Command › Security › Data Requests Management (`/(command)/security/data-requests`). */
export default function DataRequestsScreen() {
  return <CommandRoute desk={DataRequestsDesk} phone={DataRequestsPhone} live={LiveDataRequests} title="Data Requests" subtitle="Privacy requests: export, access, correction and deletion" />;
}
