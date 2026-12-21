import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveRetention } from '@/features/command/users-growth/LiveRetention';
import { RETENTION_TITLE, RetentionSampleDesk, RetentionSamplePhone } from '@/features/command/users-growth/RetentionViews';

/** Maple Command › Users & Growth › Retention: who stays, who pays, who comes back for the next term and why others leave. */
export default function RetentionScreen() {
  return <CommandRoute desk={RetentionSampleDesk} phone={RetentionSamplePhone} live={LiveRetention} title={RETENTION_TITLE} subtitle="Who stays, who pays and why others leave" />;
}
