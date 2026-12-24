/**
 * A learner's own activity for the activity page: read from the Go API, drawn through activity-live.ts, and saved
 * back through the same calls the earlier workspace uses. Each action settles when the server has answered and
 * rejects with the server's own words, which the page shows; nothing is marked saved or handed in before then.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { LearnerActivity } from '@/features/learner/subjects/activity';
import { useActivityWork, useLearnerActivity } from '@/features/learner/subjects/subjects-api';
import { API_URL } from '@/lib/api/client';

import { attemptBody, DISCUSSION_NOT_OPEN, pageFits, secondPartBody, teacherHref, viewFromApi } from './activity-live';
import type { ActivityActions, ActivityView } from './activity-page';

export type LiveActivity =
  | { readonly state: 'loading' }
  | { readonly state: 'failed'; readonly message: string; readonly retry: () => void }
  /** Not an activity this page draws (a project or a practical, which keep their own pages). */
  | { readonly state: 'elsewhere' }
  | { readonly state: 'ready'; readonly view: ActivityView; readonly actions: ActivityActions };

export function useLiveActivity(key: string, activity: number): LiveActivity {
  const read = useLearnerActivity(key, activity);
  const work = useActivityWork(key, activity);
  const client = useQueryClient();
  const { start, save, submit, reflect, saveSecond, submitSecond } = work;
  const startWork = start.mutateAsync;
  const saveWork = save.mutateAsync;
  const submitWork = submit.mutateAsync;
  const saveReflection = reflect.mutateAsync;
  const saveAnswers = saveSecond.mutateAsync;
  const submitAnswers = submitSecond.mutateAsync;
  const askTeacher = read.data ? teacherHref(read.data) : '';

  const actions = useMemo<ActivityActions>(() => {
    /** The work as the server last answered it: every action reads it fresh, so one never sends another's stale copy. */
    const latest = (): LearnerActivity => {
      const now = client.getQueryData<LearnerActivity>(['learner', 'subjects', key, 'activities', activity]);
      if (!now) throw new Error('Could not load this activity.');
      return now;
    };
    const keep: ActivityActions['save'] = async (draft) => {
      const now = latest().attempt ? latest() : await startWork();
      await saveWork(attemptBody(now, draft));
    };
    const keepAnswers: ActivityActions['savePartTwo'] = async (answers) => {
      await saveAnswers(secondPartBody(latest(), answers));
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
      post: async () => {
        throw new Error(DISCUSSION_NOT_OPEN);
      },
      attach: null,
      removeFile: async () => undefined,
      reportProblem: null,
      reportResource: null,
      teacherHref: askTeacher,
    };
  }, [client, key, activity, askTeacher, startWork, saveWork, submitWork, saveReflection, saveAnswers, submitAnswers]);

  const view = useMemo(() => (read.data && pageFits(read.data.activity) ? viewFromApi(key, read.data, API_URL) : null), [key, read.data]);

  if (read.isPending) return { state: 'loading' };
  if (read.isError) return { state: 'failed', message: read.error.message, retry: () => void read.refetch() };
  if (!view) return { state: 'elsewhere' };
  return { state: 'ready', view, actions };
}
