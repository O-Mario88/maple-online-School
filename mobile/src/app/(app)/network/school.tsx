import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { FeedDesk, FeedPhone } from '@/features/network/feed/FeedPage';
import { NetworkStatus } from '@/lib/network/live';
import { useSchoolSpace } from '@/lib/network/live-spaces-hook';
import { mockData } from '@/lib/mock';

/** Real builds: the same designed page on the school's own posts from the API. */
function LiveSchool() {
  const { wide } = useShell();
  const live = useSchoolSpace();
  if (!live.home) return <NetworkStatus pending={live.pending} error={live.error} />;
  return wide ? <FeedDesk home={live.home} ops={live.ops} /> : <FeedPhone home={live.home} ops={live.ops} />;
}

/**
 * A school's own School Network dashboard (reference 5): its feed, reach, events and pathway. This is
 * where School Community now lives.
 */
export default function NetworkSchoolScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  if (!mock) return <LiveSchool />;
  const home = mock.learner.schoolSpace;
  return wide ? <FeedDesk home={home} /> : <FeedPhone home={home} />;
}
