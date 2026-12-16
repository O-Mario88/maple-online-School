/**
 * A real build's learning space: the learner's level posts from the network API drawn as the sample's
 * page (lib/network/live-learning.ts), with every button going to the API. When a call fails the learner
 * is told why and the page puts the button back.
 */
import { useMemo } from 'react';

import type { NetworkOps } from '@/features/network/useLearnerNetwork';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { personPhoto } from '@/lib/person-photo';
import { useClasses } from '@/lib/school/queries';
import { toast } from '@/lib/toast';

import { useAnswer, useCreatePost, useLearningSpace, useNetFeed, useReact, useReport } from './feed-queries';
import type { LearnerNetworkHome } from './learner-home';
import { homeClass, learnerSpaceFrom } from './live-learning';
import { sent } from './sent';

const HERO = require('@/assets/images/network-learner-hero.jpg') as number;
const NO_CLASS = 'Join a class first, then you can ask your level.';

async function attempt(run: () => Promise<unknown>): Promise<boolean> {
  try {
    await run();
    return true;
  } catch (e) {
    toast((e as Error).message);
    return false;
  }
}

function useLearningOps(cls: { institution: number; class_level: number } | undefined): NetworkOps {
  const create = useCreatePost();
  const react = useReact();
  const answer = useAnswer();
  const report = useReport();
  const mark = (kind: 'join' | 'helpful' | 'save') => (id: string, on: boolean) => attempt(() => react.mutateAsync({ id: Number(id), kind, on }));
  return {
    answer: async (q, body) => sent(await answer.submit({ id: Number(q.id), body })),
    ask: async (body) => {
      if (!cls) {
        toast(NO_CLASS);
        return false;
      }
      const asked = await create.submit({ kind: 'question', scope: 'school_level', school: cls.institution, level: cls.class_level, body });
      if (asked.status === 'done') toast('Sent. A moderator checks learners’ questions before your level sees them.');
      return sent(asked);
    },
    join: (id) => mark('join')(id, true),
    helpful: mark('helpful'),
    save: mark('save'),
    report: async (id, reason) => sent(await report.submit({ id: Number(id), reason })),
  };
}

export function useLiveLearning(): { pending: boolean; error: Error | null; home: LearnerNetworkHome | null; ops: NetworkOps } {
  const me = useMe();
  const feed = useNetFeed('all');
  const classes = useClasses();
  const space = useLearningSpace();
  const cls = homeClass(classes.data ?? []);
  const ops = useLearningOps(cls);
  const home = useMemo(() => {
    if (!me.data || !feed.data || !classes.data || !space.data) return null;
    const active = me.data.memberships.filter((m) => m.status === 'active');
    const school = (active.find((m) => m.institution_id === cls?.institution) ?? active[0])?.institution_name ?? '';
    const photo = personPhoto(me.data.photo_url, API_URL);
    return learnerSpaceFrom({ name: me.data.full_name, photo, school, cls: cls ?? null, posts: feed.data, space: space.data, hero: HERO, apiBase: API_URL, now: new Date() });
  }, [me.data, feed.data, classes.data, space.data, cls]);
  const queries = [me, feed, classes, space];
  return { pending: queries.some((q) => q.isPending), error: queries.find((q) => q.error)?.error ?? null, home, ops };
}
