import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { LiveOnboardingWorkspace } from '@/features/school/live/LiveSchoolWorkspace';
import { OnboardingDesk, OnboardingPhone } from '@/features/school/onboarding/OnboardingViews';
import { mockData } from '@/lib/mock';

/** Inventory 59: the 15-Minute Self-Service School Onboarding Wizard (`/(school-admin)/onboarding`). */
export default function OnboardingWizardScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { plan } = useLocalSearchParams<{ plan?: string }>();
  const picked = typeof plan === 'string' ? plan : undefined;
  if (!mock) return <LiveOnboardingWorkspace desk={OnboardingDesk} phone={OnboardingPhone} plan={picked} />;
  const o = mock.portal.school.onboarding;
  return wide ? <OnboardingDesk o={o} plan={picked} /> : <OnboardingPhone o={o} plan={picked} />;
}
