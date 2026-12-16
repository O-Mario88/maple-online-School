import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveOps } from '@/features/command/ops/LiveOps';
import { OpsDesk, OpsPhone } from '@/features/command/views/OpsViews';

/** Maple Command › System Operations, LiveKit Health & River Job Queues (`/(command)/ops`). */
export default function OpsScreen() {
  return <CommandRoute desk={OpsDesk} phone={OpsPhone} live={LiveOps} title="Operations" subtitle="API latency, database, job queues and live class quality" />;
}
