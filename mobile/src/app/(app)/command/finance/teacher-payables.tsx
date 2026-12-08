import { PayablesDesk, PayablesPhone } from '@/features/command/finance/PayablesViews';
import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveTeacherPayouts } from '@/features/command/payouts/TeacherPayoutsScreen';

/** Maple Command › Finance › Teacher Payables & Liability Register (`/(command)/finance/teacher-payables`). */
export default function TeacherPayablesScreen() {
  return <CommandRoute desk={PayablesDesk} phone={PayablesPhone} live={LiveTeacherPayouts} title="Teacher Payables" subtitle="Earnings, payouts, reserves, disputes and liability" />;
}
