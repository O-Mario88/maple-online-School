import { ScannerScreen } from '@/features/school/admin/Scanner';
import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveScanner } from '@/features/school/live/LiveScanner';

export default function ScanScreen() {
  return <AdminRoute desk={ScannerScreen} phone={ScannerScreen} live={LiveScanner} title="QR Scanner" subtitle="Gate entry, gate exit and lesson check" />;
}
