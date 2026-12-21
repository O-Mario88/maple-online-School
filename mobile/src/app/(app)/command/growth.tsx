import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveUserManagement } from '@/features/command/users-growth/LiveUserManagement';
import { UserManagementDesk, UserManagementPhone, USERS_TITLE } from '@/features/command/users-growth/UserManagementViews';

/** Maple Command › Users & Growth › User Management: every account, how people sign up, and access to it. */
export default function UserManagementScreen() {
  return <CommandRoute desk={UserManagementDesk} phone={UserManagementPhone} live={LiveUserManagement} title={USERS_TITLE} subtitle="Every account, how people sign up, and access to it" />;
}
