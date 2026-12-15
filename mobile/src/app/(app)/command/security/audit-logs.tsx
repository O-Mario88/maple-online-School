import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveCommandSecurity } from '@/features/command/LiveCommandScreens';
import { AuditDesk, AuditPhone } from '@/features/command/views/AuditViews';

function LiveAuditLogs() {
  return <LiveCommandSecurity title="Audit Logs" />;
}

/** Maple Command › Security › Enterprise Audit Logs (`/(command)/security/audit-logs`). */
export default function AuditLogsScreen() {
  return <CommandRoute desk={AuditDesk} phone={AuditPhone} live={LiveAuditLogs} title="Audit Logs" subtitle="Immutable record of privileged actions and data access" />;
}
