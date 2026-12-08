import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveTeacherPayouts } from '@/features/command/payouts/TeacherPayoutsScreen';
import { PayoutsDesk, PayoutsPhone } from '@/features/command/views/PayoutsViews';

/** Maple Command › Teacher Payout Approvals, Disbursals & Dispute Center (`/(command)/finance/payouts`). */
export default function PayoutsScreen() {
  return <CommandRoute desk={PayoutsDesk} phone={PayoutsPhone} live={LiveTeacherPayouts} title="Teacher Payouts" subtitle="Dual-admin payout approvals, disbursals, retries and disputes" />;
}
