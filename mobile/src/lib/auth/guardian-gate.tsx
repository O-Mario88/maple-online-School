import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';

import { useMe } from './auth-context';

/**
 * A learner under 18 whose parent or guardian hasn't agreed yet can't use the signed-in app (the API answers 403
 * guardian_consent_required), so they go to /guardian-consent to ask one. Everyone else, and anyone whose account
 * is still loading, goes straight in.
 */
export function GuardianGate({ children }: { children: ReactNode }) {
  const me = useMe();
  if (me.data?.guardian_status === 'pending') return <Redirect href="/guardian-consent" />;
  return children;
}
