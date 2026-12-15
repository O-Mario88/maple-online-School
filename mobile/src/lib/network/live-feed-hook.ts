/**
 * A real build's School Network home feed: the role's designed page (lib/network/frames.ts) with the
 * signed-in person, their network's posts and the right column worked out from them. Every button goes
 * to the API; when it can't, the person is told why.
 */
import { useMemo } from 'react';

import { iconArt } from '@/components/picture';
import type { FeedOps } from '@/features/network/feed/FeedPage';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadMessages } from '@/lib/messages/unread';
import { leaderSchools } from '@/lib/roles';
import { useClasses } from '@/lib/school/queries';
import { toast } from '@/lib/toast';

import type { components } from '@/lib/api/schema';

import type { FeedHome, FeedPost, RailCard } from './feed';
import { useComment, useCreatePost, useFollowSchool, useNetFeed, useReact, useReport, useAnswer } from './feed-queries';
import { FEED_FRAMES, feedHome, MY_SCHOOL, profileHref } from './frames';
import { type ApiNetPost, feedPostFrom } from './from-api';
import { draftFor, type FeedRole, liveRight, teachersToMeet } from './live-feed';
import { schoolCardFrom } from './live-profile';
import { useNetworkSchools } from './queries';
import { sent } from './sent';

const ROLE_LABEL: Readonly<Record<FeedRole, string>> = { learner: 'Learner', parent: 'Parent', teacher: 'Teacher', school: 'School Admin' };
const PERSON = iconArt('person', 'slate');
const SCHOOL = iconArt('building', 'blue');
const CARD_ART = { photo: require('@/assets/images/network-campus.jpg') as number, crest: SCHOOL };
type ApiSchool = components['schemas']['NetworkSchool'];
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
  };
}

/**
 * A learner's own right-column cards, as the sample's: a listed school to look at (one they follow
 * first, else the first listed) and their own teachers to connect with.
 */
function learnerCards(posts: readonly ApiNetPost[], listed: readonly ApiSchool[], classes: Parameters<typeof teachersToMeet>[0], schools: Parameters<typeof teachersToMeet>[1], now: Date): RailCard[] {
  const followed = new Set(posts.filter((p) => p.following && p.school).map((p) => p.school?.id));
  const school = listed.find((s) => followed.has(s.id)) ?? listed[0];
  const people = teachersToMeet(classes, schools);
  return [...(school ? [{ kind: 'school' as const, school: schoolCardFrom(school, CARD_ART, now) }] : []), ...(people ? [people] : [])];
}

export function useLiveFeed(role: FeedRole): { pending: boolean; error: Error | null; home: FeedHome | null; ops: FeedOps } {
  const me = useMe();
  const feed = useNetFeed('all');
  const classes = useClasses();
  const listed = useNetworkSchools();
  const unread = useUnreadMessages();
  const memberships = useMemo(() => me.data?.memberships ?? [], [me.data]);
  const leads = leaderSchools(memberships).map((s) => s.id);
  const places = { classes: classes.data ?? [], leads };
  const ops = useFeedOps(role, places);
  const home = useMemo(() => {
    if (!me.data || !feed.data) return null;
    const first = memberships.find((m) => m.status === 'active');
    const slug = first ? listed.data?.find((s) => s.id === first.institution_id)?.slug : undefined;
    const school = first ? { name: first.institution_name, href: slug ? profileHref(slug) : MY_SCHOOL } : undefined;
    const person = role === 'school' && first ? { name: first.institution_name, role: ROLE_LABEL.school, avatar: SCHOOL } : { name: me.data.full_name, role: ROLE_LABEL[role], avatar: PERSON };
    const now = new Date();
    return feedHome(FEED_FRAMES[role], {
      person,
      ...(role === 'school' && first ? { account: { name: first.institution_name, avatar: SCHOOL } } : {}),
      school,
      posts: feed.data.map((p) => feedPostFrom(p, API_URL, now, me.data?.id)),
      // Real counts only: none of the design's sample ones.
      counts: { messages: unread },
      right: [...(role === 'learner' ? learnerCards(feed.data, listed.data ?? [], classes.data ?? [], memberships, now) : []), ...liveRight(role, feed.data)],
    });
  }, [me.data, feed.data, memberships, role, listed.data, classes.data, unread]);
  const queries = [me, feed];
  return { pending: queries.some((q) => q.isPending), error: queries.find((q) => q.error)?.error ?? null, home, ops };
}
