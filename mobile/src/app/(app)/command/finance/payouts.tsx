import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LivePayouts } from '@/features/command/payouts/LivePayouts';
import { PayoutsDesk, PayoutsPhone } from '@/features/command/views/PayoutsViews';

/** Maple Command › Teacher Payout Approvals, Disbursals & Dispute Center (`/(command)/finance/payouts`). */
export default function PayoutsScreen() {
  return <CommandRoute desk={PayoutsDesk} phone={PayoutsPhone} live={LivePayouts} title="Teacher Payouts" subtitle="Dual-admin payout approvals, disbursals, retries and disputes" />;
}
