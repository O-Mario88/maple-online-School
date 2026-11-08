import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { FeedDesk, FeedPhone } from '@/features/network/feed/FeedPage';
import { NetworkStatus } from '@/lib/network/live';
import { useTeacherSpace } from '@/lib/network/live-spaces-hook';
import { mockData } from '@/lib/mock';

/** Real builds: the same designed page on the teacher's classes and posts from the API. */
function LiveTeaching() {
  const { wide } = useShell();
  const live = useTeacherSpace();
  if (!live.home) return <NetworkStatus pending={live.pending} error={live.error} />;
  return wide ? <FeedDesk home={live.home} ops={live.ops} /> : <FeedPhone home={live.home} ops={live.ops} />;
}

/**
 * The teacher's School Network space (references 5 and 6): their classes, questions for their learners
 * with the answers waiting for feedback, fellow teachers' ideas, jobs and PD.
 */
export default function NetworkTeachingScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  if (!mock) return <LiveTeaching />;
  const home = mock.learner.teacherSpace;
  return wide ? <FeedDesk home={home} /> : <FeedPhone home={home} />;
}
