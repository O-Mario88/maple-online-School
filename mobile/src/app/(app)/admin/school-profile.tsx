import { AdminRoute } from '@/features/school/kit/AdminRoute';
import { LiveAdminWorkspace } from '@/features/school/live/LiveSchoolWorkspace';
import { SchoolProfileDesk, SchoolProfilePhone } from '@/features/school/profile/ProfileViews';

function LiveSchoolProfile() {
  return <LiveAdminWorkspace module="profile" propKey="schoolProfile" desk={SchoolProfileDesk} phone={SchoolProfilePhone} loadingLabel="Loading school profile" />;
}

/** School Profile Management (`/(school-admin)/school-profile`): the school's public School Network profile, edited, previewed and published. */
export default function AdminSchoolProfileScreen() {
  return <AdminRoute desk={SchoolProfileDesk} phone={SchoolProfilePhone} live={LiveSchoolProfile} title="School Profile" subtitle="Your public profile on the Maple School Network" />;
}
