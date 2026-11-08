/**
 * A real build's answers review: the teacher's question and every answer from the network API, framed
 * by their teacher space's menu, with feedback going back to the API.
 */
import { useMemo } from 'react';

import type { ReviewOps } from '@/features/network/AnswersReview';
import { toast } from '@/lib/toast';

import type { FeedHome } from './feed';
import { useAnswers, useFeedback, useNetPost } from './feed-queries';
import { useTeacherSpace } from './live-spaces-hook';
import { type QuestionReview, reviewFrom } from './review';

export interface LiveReview {
  pending: boolean;
  error: Error | null;
  review: QuestionReview | null;
  viewer: FeedHome | null;
  ops: ReviewOps;
}

const NOT_YOURS = 'Only the teacher who asked sees every answer.';

export function useLiveReview(id: number | null): LiveReview {
  const post = useNetPost(id);
  const answers = useAnswers(id);
  const space = useTeacherSpace();
  const feedback = useFeedback();
  const review = useMemo(() => (post.data && answers.data ? reviewFrom(post.data, answers.data.results) : null), [post.data, answers.data]);
  const ops: ReviewOps = {
    feedback: async (answer, text, helpful) => {
      try {
        await feedback.mutateAsync({ id: Number(answer), feedback: text, helpful });
        return true;
      } catch (e) {
        toast((e as Error).message);
        return false;
      }
    },
  };
  const notYours = answers.data && answers.data.shown !== 'all' ? new Error(NOT_YOURS) : null;
  return {
    // A bad link loads nothing, so it isn't pending (the page says it wasn't found).
    pending: id != null && (post.isPending || answers.isPending || space.pending),
    error: post.error ?? answers.error ?? notYours ?? space.error,
    review: notYours ? null : review,
    viewer: space.home,
    ops,
  };
}
