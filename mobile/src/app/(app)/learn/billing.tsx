import { useMemo } from 'react';

import {
  LearnerBillingScreen,
  LiveLearnerBillingScreen,
} from '@/features/learner/billing/LearnerBillingScreen';
import { mockData } from '@/lib/mock';

/**
 * Billing & Subscriptions (/learn/billing): renders the approved LearnerBillingScreen on the
 * Go API in real builds, and on sample data in design builds.
 */
export default function BillingScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveLearnerBillingScreen />;
  return <LearnerBillingScreen hub={mock.learner.billingHub} />;
}
