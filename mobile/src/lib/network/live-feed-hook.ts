/**
 * A real build's School Network home feed: the role's designed page (lib/network/frames.ts) with the
 * signed-in person, their network's posts and the right column worked out from them. Every button goes
 * to the API; when it can't, the person is told why.
 */
import { useMemo } from 'react';

import { iconArt } from '@/components/picture';
import type { FeedOps } from '@/features/network/feed/FeedPage';
import { apiLink } from '@/lib/api/api-url';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadMessages } from '@/lib/messages/unread';
import { personPhoto } from '@/lib/person-photo';
import { leaderSchools } from '@/lib/roles';
import { useClasses } from '@/lib/school/queries';
import { toast } from '@/lib/toast';

import type { components } from '@/lib/api/schema';

import type { FeedHome, FeedPost, RailCard } from './feed';
import { useAnswer, useComment, useCreatePost, useFollowSchool, useNetFeed, useNetPost, useNetworkPeople, useReact, useReport, useShare, useTrending } from './feed-queries';
import { FEED_FRAMES, feedHome, MY_SCHOOL, profileHref } from './frames';
import { type ApiNetPost, feedPostFrom } from './from-api';
import { draftFor, type FeedRole, homePosts, liveRight, peopleToMeet } from './live-feed';
import { schoolCardFrom } from './live-profile';
import { useNetworkSchools } from './queries';
import { sent } from './sent';

const ROLE_LABEL: Readonly<Record<FeedRole, string>> = { learner: 'Learner', parent: 'Parent', teacher: 'Teacher', school: 'School Admin' };
const PERSON = iconArt('person', 'slate');
const SCHOOL = iconArt('building', 'blue');
const CAMPUS = require('@/assets/images/network-campus.jpg') as number;
type ApiSchool = components['schemas']['NetworkSchool'];
type ApiPerson = components['schemas']['NetworkPerson'];

/** The school's own campus photo and crest, or a campus picture and a school mark until it adds them. */
const cardArt = (s: ApiSchool) => ({ photo: s.photo ? { uri: apiLink(s.photo, API_URL) } : CAMPUS, crest: s.crest ? { uri: apiLink(s.crest, API_URL) } : SCHOOL });
const NO_POST = 'Parents follow schools, events and updates here. Posting is for learners, teachers and schools.';

/** Runs an API call for a button: true when it went through, otherwise the reason is shown. */
async function attempt(run: () => Promise<unknown>): Promise<boolean> {
  try {
    await run();
    return true;
  } catch (e) {
    toast((e as Error).message);
    return false;
  }
}

export function useFeedOps(role: FeedRole, places: Parameters<typeof draftFor>[1]): FeedOps {
  const create = useCreatePost();
  const react = useReact();
  const share = useShare();
  const follow = useFollowSchool();
  const comment = useComment();
  const answer = useAnswer();
  const report = useReport();
  const id = (p: FeedPost) => Number(p.id);
  return {
    post: async (body) => {
      const draft = draftFor(role, places);
      if (!draft) {
        toast(NO_POST);
        return false;
      }
      const posted = await create.submit({ ...draft, body });
      if (posted.status === 'done' && posted.value.status === 'pending') toast('Posted. A moderator will check it before others see it.');
      return sent(posted);
    },
    react: (p, kind, on) => attempt(() => react.mutateAsync({ id: id(p), kind, on })),
    follow: (p, on) => (p.author.schoolId == null ? Promise.resolve(false) : attempt(() => follow.mutateAsync({ id: p.author.schoolId as number, on }))),
    followSchool: (school, on) => attempt(() => follow.mutateAsync({ id: school, on })),
    comment: async (p, body) => sent(await comment.submit({ id: id(p), body })),
    answer: async (p, body) => sent(await answer.submit({ id: id(p), body })),
    report: async (p, reason) => sent(await report.submit({ id: id(p), reason })),
    share: (p) => attempt(() => share.mutateAsync(id(p))),
  };
}

/**
 * A learner's own right-column cards, as the design's: a listed school to look at (the one Maple is featuring,
 * else one they follow, else the first listed) and people at their level in other schools to connect with.
 */
function learnerCards(posts: readonly ApiNetPost[], listed: readonly ApiSchool[], people: readonly ApiPerson[], now: Date): RailCard[] {
  const followed = new Set(posts.filter((p) => p.following && p.school).map((p) => p.school?.id));
  const school = listed.find((s) => s.featured) ?? listed.find((s) => followed.has(s.id)) ?? listed[0];
  const connect = peopleToMeet(people, API_URL);
  return [...(school ? [{ kind: 'school' as const, school: schoolCardFrom(school, cardArt(school), now) }] : []), ...(connect ? [connect] : [])];
}

/** The role's feed; a post opened from the search box or a link comes first. */
export function useLiveFeed(role: FeedRole, opened: number | null = null): { pending: boolean; error: Error | null; home: FeedHome | null; ops: FeedOps } {
  const me = useMe();
  const feed = useNetFeed('all');
  const first = useNetPost(opened);
  const classes = useClasses();
  const listed = useNetworkSchools();
  const people = useNetworkPeople(role === 'learner');
  const trending = useTrending();
  const unread = useUnreadMessages();
  const memberships = useMemo(() => me.data?.memberships ?? [], [me.data]);
  const leads = leaderSchools(memberships).map((s) => s.id);
  const places = { classes: classes.data ?? [], leads };
  const ops = useFeedOps(role, places);
  const home = useMemo(() => {
    if (!me.data || !feed.data) return null;
    const own = memberships.find((m) => m.status === 'active');
    const slug = own ? listed.data?.find((s) => s.id === own.institution_id)?.slug : undefined;
    const school = own ? { name: own.institution_name, href: slug ? profileHref(slug) : MY_SCHOOL } : undefined;
    const person =
      role === 'school' && own
        ? { name: own.institution_name, role: ROLE_LABEL.school, avatar: SCHOOL }
        : { name: me.data.full_name, role: ROLE_LABEL[role], avatar: personPhoto(me.data.photo_url, API_URL) ?? PERSON };
    const now = new Date();
    return feedHome(FEED_FRAMES[role], {
      person,
      ...(role === 'school' && own ? { account: { name: own.institution_name, avatar: SCHOOL } } : {}),
      school,
      posts: [...(first.data ? [first.data] : []), ...homePosts(role, feed.data).filter((p) => p.id !== first.data?.id)].map((p) => feedPostFrom(p, API_URL, now, me.data?.id)),
      // Real counts only: none of the design's sample ones.
      counts: { messages: unread },
      right: [...(role === 'learner' ? learnerCards(feed.data, listed.data ?? [], people.data ?? [], now) : []), ...liveRight(role, feed.data, trending.data)],
    });
  }, [me.data, feed.data, first.data, memberships, role, listed.data, people.data, trending.data, unread]);
  const queries = [me, feed];
  const waiting = opened !== null && first.isPending;
  return { pending: waiting || queries.some((q) => q.isPending), error: queries.find((q) => q.error)?.error ?? null, home: waiting ? null : home, ops };
}
