import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveSchoolApprovals } from '@/features/command/school-approvals/LiveSchoolApprovals';
import { APPROVALS_TITLE, SchoolApprovalsDesk, SchoolApprovalsPhone } from '@/features/command/school-approvals/SchoolApprovalsViews';

/** Maple Command › School approvals (Edwin's School Connect mockup 19): the results and profiles schools send. */
export default function SchoolApprovalsScreen() {
  return <CommandRoute desk={SchoolApprovalsDesk} phone={SchoolApprovalsPhone} live={LiveSchoolApprovals} title={APPROVALS_TITLE} subtitle="Results and school profiles waiting for Maple" />;
}
