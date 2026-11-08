import { Redirect, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { NetworkProfileDesk, NetworkProfilePhone } from '@/features/network/NetworkProfilePage';
import { NetworkStatus } from '@/lib/network/live';
import { feedRoleOf } from '@/lib/network/live-feed';
import { useLiveProfile } from '@/lib/network/live-profile-hook';
import { mockData } from '@/lib/mock';
import { usePortal } from '@/lib/portal-context';

/** Real builds: a listed school's profile from the API; an unknown link goes to school discovery. */
function LiveProfile({ slug, portal }: { slug: string; portal: string }) {
  const { wide } = useShell();
  const live = useLiveProfile(slug, feedRoleOf(portal));
  if (live.pending || live.error) return <NetworkStatus pending={live.pending} error={live.error} />;
  if (!live.sp) return <Redirect href="/learn/schools" />;
  if (wide && live.viewer) return <NetworkProfileDesk sp={live.sp} viewer={live.viewer} ops={live.ops} />;
  return <NetworkProfilePhone sp={live.sp} ops={live.ops} />;
}

/** A school's public School Network profile (reference 6), framed by the viewer's own network menu. */
export default function NetworkSchoolProfileScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { portal } = usePortal();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const l = mock?.learner;
  if (!l) return <LiveProfile slug={slug} portal={portal} />;
  if (slug !== l.riversideProfile.slug) return <Redirect href="/learn/schools" />;
  const viewer = { teacher: l.teacherFeed, school: l.schoolFeed, parent: l.communityFeed, learner: l.learnerFeed }[feedRoleOf(portal)];
  return wide ? <NetworkProfileDesk sp={l.riversideProfile} viewer={viewer} /> : <NetworkProfilePhone sp={l.riversideProfile} />;
}
