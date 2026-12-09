import { PayablesDesk, PayablesPhone } from '@/features/command/finance/PayablesViews';
import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LivePayables } from '@/features/command/payables/LivePayables';

/** Maple Command › Finance › Teacher Payables & Liability Register (`/(command)/finance/teacher-payables`). */
export default function TeacherPayablesScreen() {
  return <CommandRoute desk={PayablesDesk} phone={PayablesPhone} live={LivePayables} title="Teacher Payables" subtitle="Earnings, payouts, reserves, disputes and liability" />;
}
