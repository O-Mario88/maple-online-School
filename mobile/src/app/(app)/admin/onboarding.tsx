import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { LiveOnboarding } from '@/features/school/live/LiveOnboarding';
import { OnboardingDesk, OnboardingPhone } from '@/features/school/onboarding/OnboardingViews';
import { mockData } from '@/lib/mock';
import { useSampleLearnerPlans } from '@/lib/school/learner-plans';
import type { SchoolAdmin } from '@/mock/portal';

/** Inventory 59: the 15-Minute Self-Service School Onboarding Wizard (`/(school-admin)/onboarding`). */
export default function OnboardingWizardScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { plan } = useLocalSearchParams<{ plan?: string }>();
  const picked = typeof plan === 'string' ? plan : undefined;
  // Real builds draw the same wizard on the school's onboarding from the Go API.
  if (!mock) return <LiveOnboarding plan={picked} />;
  return <SampleOnboarding school={mock.portal.school} wide={wide} plan={picked} />;
}

function SampleOnboarding({ school, wide, plan }: { school: SchoolAdmin; wide: boolean; plan?: string }) {
  const plans = useSampleLearnerPlans(school.learnerPlans);
  const o = school.onboarding;
  return wide ? <OnboardingDesk o={o} plans={plans} plan={plan} /> : <OnboardingPhone o={o} plans={plans} plan={plan} />;
}
