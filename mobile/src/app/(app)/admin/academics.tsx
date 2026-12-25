import { LiveStructure } from '@/features/school/academics/LiveStructure';
import { StructureDesk, StructurePhone } from '@/features/school/academics/StructureViews';
import { AdminRoute } from '@/features/school/kit/AdminRoute';

/**
 * Academic Structure (`/admin/academics`): campuses, academic years, terms, grade streams, the subject matrix, grading
 * scales and competency frameworks, for the school's leaders (Edwin's design of 23 Dec 2026).
 */
export default function AcademicsScreen() {
  return <AdminRoute desk={StructureDesk} phone={StructurePhone} live={LiveStructure} title="Academic Structure" subtitle="Campuses, terms, grade streams, subjects and grading" />;
}
