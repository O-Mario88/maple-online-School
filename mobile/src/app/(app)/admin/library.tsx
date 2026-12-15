import { LibraryDesk, LibraryPhone } from '@/features/school/admin/LibraryViews';
import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveAdminWorkspace } from '@/features/school/live/LiveSchoolWorkspace';

function LiveSchoolLibrary() {
  return <LiveAdminWorkspace module="library" propKey="library" desk={LibraryDesk} phone={LibraryPhone} loadingLabel="Loading school library" />;
}

/** Institutional Private Library & Curriculum Repository, with the public library and school-to-school sharing (`/(school-admin)/library`). */
export default function LibraryScreen() {
  return <AdminRoute desk={LibraryDesk} phone={LibraryPhone} live={LiveSchoolLibrary} title="Library" subtitle="Your school's textbooks, past papers and lesson plans" />;
}
