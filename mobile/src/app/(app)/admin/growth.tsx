import { GrowthDesk, GrowthPhone } from '@/features/school/growth/GrowthViews';
import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveAdminGrowth } from '@/features/school/live/LiveSchoolScreens';

/** School Growth (`/(school-admin)/growth`): privacy-safe School Network totals, recommendations and admissions conversions. */
export default function AdminGrowthScreen() {
  return <AdminRoute desk={GrowthDesk} phone={GrowthPhone} live={LiveAdminGrowth} title="School Growth" subtitle="Your School Network visibility, recommendations and conversions" />;
}
