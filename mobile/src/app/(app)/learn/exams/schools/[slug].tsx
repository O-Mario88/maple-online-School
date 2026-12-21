import { Redirect, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { LiveProfile } from '@/features/learner/exams/profile/LiveProfile';
import { adaptProfile } from '@/features/learner/exams/profile/profile';
import { ProfileDesk, ProfilePhone } from '@/features/learner/exams/profile/ProfileViews';
import { mockData } from '@/lib/mock';

/** A school's profile as a learner choosing where to sit or study reads it. */
export default function SchoolProfileScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { wide } = useShell();
  const mock = useMemo(() => mockData(), []);
  // Real builds run on the API; design builds keep the sample.
  if (!mock) return <LiveProfile slug={slug} />;
  const sample = mock.learner.examRegistration.profiles[slug];
  if (!sample) return <Redirect href="/learn/exams/centres" />;
  const page = adaptProfile(sample);
  return wide ? <ProfileDesk page={page} /> : <ProfilePhone page={page} />;
}
