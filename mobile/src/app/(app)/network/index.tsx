import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { FeedDesk, FeedPhone } from '@/features/network/feed/FeedPage';
import { type FeedRole, feedRoleOf } from '@/lib/network/live-feed';
import { useLiveFeed } from '@/lib/network/live-feed-hook';
import { NetworkStatus } from '@/lib/network/live';
import { mockData } from '@/lib/mock';
import { usePortal } from '@/lib/portal-context';

/** Real builds: the role's designed feed on the network API. */
function LiveNetworkFeed({ role }: { role: FeedRole }) {
  const { wide } = useShell();
  const id = Number(useLocalSearchParams<{ post?: string }>().post);
  const opened = Number.isSafeInteger(id) && id > 0 ? id : null;
  const live = useLiveFeed(role, opened);
  if (!live.home) return <NetworkStatus pending={live.pending} error={live.error} />;
  // Another post opened is another page: its feed starts afresh at the first tab.
  return wide ? <FeedDesk key={opened} home={live.home} ops={live.ops} /> : <FeedPhone key={opened} home={live.home} ops={live.ops} />;
}

/**
 * School Network home feed: one shared, verified network for learning, teaching and schools
 * (docs/school-network.md). Each role gets its own designed feed (references 1–4), on the sample in
 * design builds and on the API in real builds.
 */
export default function NetworkScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { portal } = usePortal();
  const role = feedRoleOf(portal);
  if (!mock) return <LiveNetworkFeed role={role} />;
  const l = mock.learner;
  const home = { teacher: l.teacherFeed, school: l.schoolFeed, parent: l.communityFeed, learner: l.learnerFeed }[role];
  return wide ? <FeedDesk home={home} /> : <FeedPhone home={home} avatar={l.learnerHome.avatar} />;
}
