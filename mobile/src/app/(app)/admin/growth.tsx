import { GrowthDesk, GrowthPhone } from '@/features/school/growth/GrowthViews';
import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveAdminWorkspace } from '@/features/school/live/LiveSchoolWorkspace';

function LiveGrowth() {
  return <LiveAdminWorkspace module="growth" propKey="schoolGrowth" desk={GrowthDesk} phone={GrowthPhone} loadingLabel="Loading school growth analytics" />;
}

/** School Growth (`/(school-admin)/growth`): privacy-safe School Network totals, recommendations and admissions conversions. */
export default function AdminGrowthScreen() {
  return <AdminRoute desk={GrowthDesk} phone={GrowthPhone} live={LiveGrowth} title="School Growth" subtitle="Your School Network visibility, recommendations and conversions" />;
}
