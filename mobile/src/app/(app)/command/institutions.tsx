import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveInstitutions } from '@/features/command/institutions/LiveInstitutions';
import { InstitutionsDesk, InstitutionsPhone } from '@/features/command/views/InstitutionsViews';

/** Maple Command › Institutional Tenants & School Onboarding Pipeline (`/(command)/institutions`). */
export default function InstitutionsScreen() {
  return <CommandRoute desk={InstitutionsDesk} phone={InstitutionsPhone} live={LiveInstitutions} title="Schools" subtitle="Registered schools, bottom-up opportunities, contracts and tenant quotas" />;
}
