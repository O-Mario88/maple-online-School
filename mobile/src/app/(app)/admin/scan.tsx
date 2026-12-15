import { ScannerScreen } from '@/features/school/admin/Scanner';
import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveAdminWorkspace } from '@/features/school/live/LiveSchoolWorkspace';

function LiveScanner() {
  return <LiveAdminWorkspace module="attendance" propKey="attendance" desk={ScannerScreen} phone={ScannerScreen} loadingLabel="Loading QR scanner" />;
}

export default function ScanScreen() {
  return <AdminRoute desk={ScannerScreen} phone={ScannerScreen} live={LiveScanner} title="QR Scanner" subtitle="Gate entry, gate exit and lesson check" />;
}
