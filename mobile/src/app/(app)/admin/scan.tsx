import { ScannerScreen } from '@/features/school/admin/Scanner';
import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveAdminScan } from '@/features/school/live/LiveSchoolScreens';

export default function ScanScreen() {
  return <AdminRoute desk={ScannerScreen} phone={ScannerScreen} live={LiveAdminScan} title="QR Scanner" subtitle="Gate entry, gate exit and lesson check" />;
}
