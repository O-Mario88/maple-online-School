/**
 * A real build's school profile page: the listed school (by its link's slug) and its own posts, drawn
 * as the sample's profile (lib/network/live-profile.ts) inside the viewer's own network menu.
 */
import { useMemo } from 'react';

import { iconArt } from '@/components/picture';
import type { ProfileOps } from '@/features/network/NetworkProfilePage';
import { API_URL } from '@/lib/api/client';
import { toast } from '@/lib/toast';

import type { FeedHome } from './feed';
import { useFollowSchool, useNetFeed, useReact } from './feed-queries';
import { type FeedRole } from './live-feed';
import { useLiveFeed } from './live-feed-hook';
import { profileFrom } from './live-profile';
import type { SchoolProfile } from './profile';
import { useNetworkSchools } from './queries';

const ART = {
  banner: require('@/assets/images/network-campus.jpg') as number,
  crest: iconArt('building', 'blue'),
  photo: require('@/assets/images/network-stories.jpg') as number,
};

async function attempt(run: () => Promise<unknown>): Promise<boolean> {
  try {
    await run();
    return true;
  } catch (e) {
    toast((e as Error).message);
    return false;
  }
}

export interface LiveProfile {
  pending: boolean;
  error: Error | null;
  /** Null once loaded means no listed school has this link. */
  sp: SchoolProfile | null;
  viewer: FeedHome | null;
  ops: ProfileOps;
}

export function useLiveProfile(slug: string, role: FeedRole): LiveProfile {
  const schools = useNetworkSchools();
  const posts = useNetFeed('schools');
  const viewer = useLiveFeed(role);
  const follow = useFollowSchool();
  const react = useReact();
  const school = schools.data?.find((s) => s.slug === slug);
  const sp = useMemo(() => (school && posts.data ? profileFrom(school, posts.data, { apiBase: API_URL, now: new Date(), art: ART }) : null), [school, posts.data]);
  const ops: ProfileOps = {
    follow: (on) => (school ? attempt(() => follow.mutateAsync({ id: school.id, on })) : Promise.resolve(false)),
    react: (p, kind, on) => attempt(() => react.mutateAsync({ id: Number(p.id), kind, on })),
  };
  const queries = [schools, posts];
  return {
    pending: queries.some((q) => q.isPending) || viewer.pending,
    error: queries.find((q) => q.error)?.error ?? viewer.error,
    sp,
    viewer: viewer.home,
    ops,
  };
}
