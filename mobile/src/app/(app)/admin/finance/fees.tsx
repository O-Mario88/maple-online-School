import { FeesDesk, FeesPhone } from '@/features/school/admin/FeesViews';
import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveFees } from '@/features/school/live/LiveFees';

/** School Finance Command & Fee Structures, Section 11A Tier 1 (`/(school-admin)/finance/fees`). */
export default function FeesScreen() {
  return <AdminRoute desk={FeesDesk} phone={FeesPhone} live={LiveFees} title="Fees & Finance" subtitle="Fee structures, collections, scholarships and arrears" />;
}
