import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { AnswersReviewDesk, AnswersReviewPhone } from '@/features/network/AnswersReview';
import { NetworkStatus } from '@/lib/network/live';
import { useLiveReview } from '@/lib/network/review-hook';
import { mockData } from '@/lib/mock';

/** Real builds: the teacher's own question and its answers from the API. */
function LiveReview({ id }: { id: number | null }) {
  const { wide } = useShell();
  const live = useLiveReview(id);
  if (!live.review) return <NetworkStatus pending={live.pending} error={live.error ?? (id == null ? new Error('That question was not found.') : null)} />;
  if (wide && live.viewer) return <AnswersReviewDesk review={live.review} viewer={live.viewer} ops={live.ops} />;
  return <AnswersReviewPhone review={live.review} ops={live.ops} />;
}

/**
 * A teacher's review of the answers to their School Network question: each learner's answer, with a
 * Helpful mark and feedback the learner sees. The sample build shows the sample question for any link.
 */
export default function NetworkQuestionScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!mock) {
    const n = Number(id);
    return <LiveReview id={Number.isInteger(n) && n > 0 ? n : null} />;
  }
  const review = mock.learner.questionReview;
  return wide ? <AnswersReviewDesk review={review} viewer={mock.learner.teacherSpace} /> : <AnswersReviewPhone review={review} />;
}
