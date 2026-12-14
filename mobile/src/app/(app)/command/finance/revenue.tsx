import { CommandRoute, type CommandData } from '@/features/command/kit/CommandRoute';
import { LiveRevenue } from '@/features/command/revenue/LiveRevenue';
import { designRevenue, RevenueDesk, RevenuePhone } from '@/features/command/views/RevenueViews';

const Desk = ({ c }: { c: CommandData }) => <RevenueDesk c={designRevenue(c)} />;
const Phone = ({ c }: { c: CommandData }) => <RevenuePhone c={designRevenue(c)} />;

/** Maple Command › Platform Revenue, Escrow & Commission Ledger, Section 11B (`/(command)/finance/revenue`). */
export default function RevenueScreen() {
  return <CommandRoute desk={Desk} phone={Phone} live={LiveRevenue} title="Revenue" subtitle="Settlement batches, teacher escrow and Maple net revenue" />;
}
