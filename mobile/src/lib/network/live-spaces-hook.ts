/**
 * Real builds' teacher and school spaces: the designed pages (lib/network/live-spaces.ts) on the
 * network API, with the feed's buttons (lib/network/live-feed-hook.ts) going to the API.
 */
import { useQueries } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { FeedOps } from '@/features/network/feed/FeedPage';
import { api, API_URL } from '@/lib/api/client';
import { personPhoto } from '@/lib/person-photo';
import { useMe } from '@/lib/auth/auth-context';
import { leaderSchools } from '@/lib/roles';
import { useUnreadMessages } from '@/lib/messages/unread';
import { useClasses } from '@/lib/school/queries';
import type { Roster } from '@/lib/school/types';

import type { FeedHome } from './feed';
import { useNetFeed } from './feed-queries';
import { profileHref } from './frames';
import { useFeedOps } from './live-feed-hook';
import { schoolSpaceFrom, teacherSpaceFrom } from './live-spaces';
import { useNetworkSchools } from './queries';

export interface LiveSpace {
  pending: boolean;
  error: Error | null;
  home: FeedHome | null;
  ops: FeedOps;
}

function status(queries: readonly { isPending: boolean; error: Error | null }[]) {
  return { pending: queries.some((q) => q.isPending), error: queries.find((q) => q.error)?.error ?? null };
}

/** Each class's learners' ids, by class id, as their rosters arrive: "32 learners" and the learners counted once. */
function useClassLearners(ids: readonly number[]): Readonly<Record<number, readonly number[]>> {
  const rosters = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['roster', id],
      queryFn: async (): Promise<Roster> => {
        const { data, error } = await api.GET('/api/v1/classes/{id}/roster/', { params: { path: { id } } });
        if (error || !data) throw new Error('Could not load the class list.');
        return data;
      },
    })),
  });
  const members = rosters.map((r) => r.data?.students.map((s) => s.student));
  // The arrays are new each render; these strings change only when the ids or the rosters do.
  const idKey = ids.join(',');
  const memberKey = members.map((m) => m?.join('.') ?? '').join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps -- idKey and memberKey stand for ids and members.
  return useMemo(() => Object.fromEntries(ids.flatMap((id, i) => (members[i] == null ? [] : [[id, members[i]]]))), [idKey, memberKey]);
}

export function useTeacherSpace(): LiveSpace {
  const me = useMe();
  const feed = useNetFeed('all');
  const mine = useNetFeed('mine');
  const classes = useClasses();
  const ops = useFeedOps('teacher', { classes: classes.data ?? [], leads: [] });
  const unread = useUnreadMessages();
  const learners = useClassLearners((classes.data ?? []).map((c) => c.id));
  const home = useMemo(() => {
    if (!me.data || !feed.data || !mine.data || !classes.data) return null;
    const photo = personPhoto(me.data.photo_url, API_URL);
    return teacherSpaceFrom({
      me: me.data.id,
      name: me.data.full_name,
      ...(photo ? { photo } : {}),
      classes: classes.data,
      learners,
      posts: feed.data,
      own: mine.data,
      unread,
      apiBase: API_URL,
      now: new Date(),
    });
  }, [me.data, feed.data, mine.data, classes.data, learners, unread]);
  return { ...status([me, feed, mine, classes]), home, ops };
}

export function useSchoolSpace(): LiveSpace {
  const me = useMe();
  const feed = useNetFeed('my-school');
  const listed = useNetworkSchools();
  const unread = useUnreadMessages();
  const lead = useMemo(() => leaderSchools(me.data?.memberships ?? [])[0], [me.data]);
  const ops = useFeedOps('school', { classes: [], leads: lead ? [lead.id] : [] });
  const home = useMemo(() => {
    if (!lead || !feed.data) return null;
    const kind = feed.data.find((p) => p.school?.id === lead.id)?.school?.kind ?? '';
    const slug = listed.data?.find((s) => s.id === lead.id)?.slug;
    return schoolSpaceFrom({ school: { ...lead, kind }, ...(slug ? { profile: profileHref(slug) } : {}), posts: feed.data, unread, apiBase: API_URL, now: new Date() });
  }, [lead, feed.data, listed.data, unread]);
  const seen = status([me, feed]);
  const notLeader = me.data && !lead ? new Error('School Network’s school space is for school leaders.') : null;
  return { pending: seen.pending && !notLeader, error: notLeader ?? seen.error, home, ops };
}
