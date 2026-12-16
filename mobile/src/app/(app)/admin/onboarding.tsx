import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { LiveOnboarding } from '@/features/school/live/LiveOnboarding';
import { OnboardingDesk, OnboardingPhone } from '@/features/school/onboarding/OnboardingViews';
import { mockData } from '@/lib/mock';

/** Inventory 59: the 15-Minute Self-Service School Onboarding Wizard (`/(school-admin)/onboarding`). */
export default function OnboardingWizardScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { plan } = useLocalSearchParams<{ plan?: string }>();
  const picked = typeof plan === 'string' ? plan : undefined;
  // Real builds draw the same wizard on the school's onboarding from the Go API.
  if (!mock) return <LiveOnboarding plan={picked} />;
  const o = mock.portal.school.onboarding;
  return wide ? <OnboardingDesk o={o} plan={picked} /> : <OnboardingPhone o={o} plan={picked} />;
}
