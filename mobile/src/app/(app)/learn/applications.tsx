import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { LiveMyApplications } from '@/features/learner/applications/LiveMyApplications';
import { adaptMyApplications } from '@/features/learner/applications/myApplications';
import { MyApplicationsDesk, MyApplicationsPhone } from '@/features/learner/applications/MyApplicationsViews';
import { mockData } from '@/lib/mock';

/** The learner's exam registration and admission applications; `?application=` opens one of their exam applications, `?tab=admission` those to schools. */
export default function MyApplicationsScreen() {
  const params = useLocalSearchParams<{ application?: string; tab?: string }>();
  const { wide } = useShell();
  const mock = useMemo(() => mockData(), []);
  // Real builds run on the API; design builds keep the sample.
  if (!mock) {
    const app = Number(params.application);
    return <LiveMyApplications opened={Number.isInteger(app) && app > 0 ? app : undefined} tab={params.tab === 'admission' || params.tab === 'exam' ? params.tab : undefined} />;
  }
  const { input, opened, thumbs } = mock.learner.examRegistration.myApplications;
  const props = { page: adaptMyApplications(input), opened, thumbs };
  return wide ? <MyApplicationsDesk {...props} /> : <MyApplicationsPhone {...props} />;
}
