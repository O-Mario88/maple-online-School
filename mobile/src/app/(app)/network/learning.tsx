import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { LearnerNetworkDesk, LearnerNetworkPhone } from '@/features/network/LearnerNetworkHome';
import { NetworkStatus } from '@/lib/network/live';
import { useLiveLearning } from '@/lib/network/live-learning-hook';
import { mockData } from '@/lib/mock';

/** Real builds: the same designed page on the learner's level posts from the network API. */
function LiveLearning() {
  const { wide } = useShell();
  const live = useLiveLearning();
  if (!live.home) return <NetworkStatus pending={live.pending} error={live.error} />;
  return wide ? <LearnerNetworkDesk home={live.home} ops={live.ops} /> : <LearnerNetworkPhone home={live.home} ops={live.ops} />;
}

/**
 * The learner's School Network learning space (references 5 and 6): their level's teacher questions,
 * projects, class and today's learning, on the sample in design builds and on the API in real builds.
 */
export default function NetworkLearningScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  if (!mock) return <LiveLearning />;
  const home = mock.learner.networkHome;
  return wide ? <LearnerNetworkDesk home={home} /> : <LearnerNetworkPhone home={home} avatar={mock.learner.learnerHome.avatar} />;
}
