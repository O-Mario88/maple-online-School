/**
 * A learner's own activity for the activity page: read from the Go API, drawn through activity-live.ts, and saved
 * back through the same calls the earlier workspace uses. Each action settles when the server has answered and
 * rejects with the server's own words, which the page shows; nothing is marked saved or handed in before then.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo } from 'react';

import type { ActivityDetail, LearnerActivity } from '@/features/learner/subjects/activity';
import { useActivityDiscussion, useActivityDiscussionActions, useActivityFollowUps, useActivityWork, useLearnerActivity } from '@/features/learner/subjects/subjects-api';
import { API_URL } from '@/lib/api/client';
import { reportStudyProblem, useStudyOpened } from '@/lib/learner-plan/queries';
import { ChangedElsewhereError } from '@/lib/work/changed-elsewhere';

import { attemptBody, pageFits, secondPartBody, teacherHref, viewFromApi } from './activity-live';
import { messageBody, waitingFor } from './activity-live-discussion';
import type { ActivityActions, ActivityView } from './activity-page';
import { useWorkFiles, type WorkCamera } from './useWorkFiles';

export type LiveActivity =
  | { readonly state: 'loading' }
  | { readonly state: 'failed'; readonly message: string; readonly retry: () => void }
  /** Not an activity this page draws: a project, a practical, or an Activity of Integration with no tasks. */
  | { readonly state: 'elsewhere'; readonly kind: ActivityDetail['kind'] }
  | { readonly state: 'ready'; readonly view: ActivityView; readonly actions: ActivityActions; readonly camera: WorkCamera | null };

/** What a message is refused with where the learner has no squad to discuss the activity with. */
const NO_DISCUSSION = 'This activity has no discussion.';
const CHANGED_ELSEWHERE = 'You also wrote in this activity on another device. The words from both are here now. Check them, then save again.';

export function useLiveActivity(key: string, activity: number): LiveActivity {
  const read = useLearnerActivity(key, activity);
  // What follows the work is read only once there is assessed work for it to follow.
  const assessed = read.data?.attempt?.status === 'assessed';
  const follow = useActivityFollowUps(key, assessed);
  // The squad's discussion is read only while the server says it is open to this learner, and what was read while
  // it was open is not drawn once the server closes it (the second part is answered alone).
  const fits = read.data ? pageFits(read.data.activity) : false;
  const squadSlug = read.data?.squad?.slug ?? '';
  const closedWhy = read.data?.squad?.discussion_closed ?? '';
  const talking = fits && read.data?.squad != null && closedWhy === '';
  const talk = useActivityDiscussion(key, activity, talking);
  const thread = talking ? (talk.data ?? null) : null;
  const { say, report } = useActivityDiscussionActions(key, activity);
  const sayIt = say.mutateAsync;
  const reportIt = report.mutateAsync;
  const work = useActivityWork(key, activity);
  const client = useQueryClient();
  const { start, save, submit, reflect, saveSecond, submitSecond } = work;
  const startWork = start.mutateAsync;
  const saveWork = save.mutateAsync;
  const submitWork = submit.mutateAsync;
  const saveReflection = reflect.mutateAsync;
  const saveAnswers = saveSecond.mutateAsync;
  const submitAnswers = submitSecond.mutateAsync;
  const { attach, removeFile, openFile, camera } = useWorkFiles(key, activity, startWork);
  const tellOpened = useStudyOpened();
  const planItems = read.data?.follow_up_plan?.items;
  const studies = useMemo(() => (planItems ?? []).filter((i) => i.study !== null), [planItems]);
  const askTeacher = read.data ? teacherHref(read.data) : '';

  // The page stays open behind what a learner follows from their plan, and doing it there ticks the item here: once
  // the work is assessed it is read again each time they come back. Work still being written is not.
  useFocusEffect(
    useCallback(() => {
      const mine = ['learner', 'subjects', key, 'activities', activity];
      if (client.getQueryData<LearnerActivity>(mine)?.attempt?.status !== 'assessed') return;
      void client.invalidateQueries({ queryKey: mine, exact: true });
      void client.invalidateQueries({ queryKey: ['learner', 'subjects', key, 'follow-ups'], exact: true });
    }, [client, key, activity]),
  );

  const readAgain = read.refetch;
  const actions = useMemo<ActivityActions>(() => {
    /** Work saved on another device first is read here and joined with this one's (useUnsentWork) for the learner to check. */
    const joined = async (saving: Promise<unknown>): Promise<void> => {
      try {
        await saving;
      } catch (e) {
        if (!(e instanceof ChangedElsewhereError) || (await readAgain()).isError) throw e;
        throw new Error(CHANGED_ELSEWHERE);
      }
    };
    /** The work as the server last answered it: every action reads it fresh, so one never sends another's stale copy. */
    const latest = (): LearnerActivity => {
      const now = client.getQueryData<LearnerActivity>(['learner', 'subjects', key, 'activities', activity]);
      if (!now) throw new Error('Could not load this activity.');
      return now;
    };
    const keep: ActivityActions['save'] = async (draft) => {
      const now = latest().attempt ? latest() : await startWork();
      await joined(saveWork(attemptBody(now, draft)));
    };
    const keepAnswers: ActivityActions['savePartTwo'] = async (answers) => {
      await joined(saveAnswers(secondPartBody(latest(), answers)));
    };
    return {
      save: keep,
      handIn: async (draft) => {
        await keep(draft);
        await submitWork();
      },
      savePartTwo: keepAnswers,
      handInPartTwo: async (answers) => {
        await keepAnswers(answers);
        await submitAnswers();
      },
      reflect: async (text) => {
        await saveReflection(text);
      },
      post: async (text, replyTo) => {
        // Nothing is sent to a discussion the server has not opened to this learner.
        if (!talking) throw new Error(closedWhy || NO_DISCUSSION);
        await sayIt(messageBody(text, replyTo));
      },
      attach,
      removeFile,
      openFile,
      reportProblem: talking && squadSlug ? async (reason) => reportIt({ slug: squadSlug, reason: reason.trim() }) : null,
      reportResource: studies.length
        ? async (title, why) => {
            const set = studies.find((i) => i.title === title);
            if (set?.study) await reportStudyProblem(set.study, why);
          }
        : null,
      openedStudy: (study) => {
        tellOpened(`rec-${study}`);
      },
      teacherHref: askTeacher,
    };
  }, [client, key, activity, askTeacher, readAgain, startWork, saveWork, submitWork, saveReflection, saveAnswers, submitAnswers, sayIt, reportIt, talking, closedWhy, squadSlug, studies, tellOpened, attach, removeFile, openFile]);

  // An open discussion not read yet, or one that could not be read, is said in the discussion itself: the work stays
  // on the page (a learner who has just handed in is not sent back to a loading page). A later read that fails keeps
  // what the last one showed.
  const talkFailed = talking && !talk.data && talk.isError ? talk.error.message : '';
  const talkPending = talking && !talk.data && !talk.isError;
  const readTalkAgain = talk.refetch;
  const view = useMemo(() => {
    if (!read.data || !pageFits(read.data.activity)) return null;
    const drawn = viewFromApi(key, read.data, API_URL, follow.data ?? [], new Date(), thread);
    if (!drawn.discussion || (!talkFailed && !talkPending)) return drawn;
    const waiting = talkFailed ? waitingFor(drawn.discussion, talkFailed, () => void readTalkAgain()) : waitingFor(drawn.discussion, 'Loading the discussion', null);
    return { ...drawn, discussion: waiting };
  }, [key, read.data, follow.data, thread, talkFailed, talkPending, readTalkAgain]);

  if (read.isPending) return { state: 'loading' };
  if (read.isError) return { state: 'failed', message: read.error.message, retry: () => void read.refetch() };
  // A failed read of the follow-ups is said, never drawn as "your teacher has set none".
  if (assessed && follow.isPending) return { state: 'loading' };
  if (assessed && follow.isError) return { state: 'failed', message: follow.error.message, retry: () => void follow.refetch() };
  if (!view) return { state: 'elsewhere', kind: read.data.activity.kind };
  return { state: 'ready', view, actions, camera };
}
