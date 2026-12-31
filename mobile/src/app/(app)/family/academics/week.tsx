import { useMemo } from 'react';

import { LiveWeek } from '@/features/parent/week/LiveWeek';
import { WeekPage } from '@/features/parent/week/WeekPage';
import { mockData } from '@/lib/mock';

/** A signed-in parent's weekly summary of the child chosen in the top bar, with the weeks before it. */
export default function FamilyWeekScreen() {
  const mock = useMemo(() => mockData(), []);
  return mock ? <WeekPage view={mock.portal.parent.week} onOpenWeek={() => undefined} /> : <LiveWeek />;
}
