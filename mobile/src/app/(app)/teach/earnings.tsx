import { useMemo } from 'react';

import {
  LiveTeacherEarningsScreen,
  SampleTeacherEarningsScreen,
} from '@/features/teacher/earnings/TeacherEarningsScreen';
import { mockData } from '@/lib/mock';

/** Teacher Earnings, Escrow Ledger & Instant Mobile-Money Payouts (/teach/earnings). */
export default function EarningsScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveTeacherEarningsScreen />;
  return <SampleTeacherEarningsScreen e={mock.teacher.earningsLedger} />;
}
