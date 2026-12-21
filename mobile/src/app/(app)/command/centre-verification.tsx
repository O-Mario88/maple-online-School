import { CentreVerificationDesk, CentreVerificationPhone, VERIFICATION_TITLE } from '@/features/command/centre-verification/CentreVerificationViews';
import { LiveCentreVerification } from '@/features/command/centre-verification/LiveCentreVerification';
import { CommandRoute } from '@/features/command/kit/CommandRoute';

/** Maple Command › Centre verification (Edwin's School Connect mockup 19): the centres, results and profiles schools send. */
export default function CentreVerificationScreen() {
  return <CommandRoute desk={CentreVerificationDesk} phone={CentreVerificationPhone} live={LiveCentreVerification} title={VERIFICATION_TITLE} subtitle="Centres, results and school profiles waiting for Maple" />;
}
