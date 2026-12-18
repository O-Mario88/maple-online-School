import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { QuestionReviewDesk, QuestionReviewPhone, type QuestionReviewProps } from '@/features/network/qa/QuestionReviewPage';
import { useAccess } from '@/lib/access/access-context';
import type { FeedHome } from '@/lib/network/feed';
import { NetworkStatus } from '@/lib/network/live';
import { useTeacherSpace } from '@/lib/network/live-spaces-hook';
import { useLiveReview } from '@/lib/network/review-hook';
import { mockData } from '@/lib/mock';

/** Days left of the free month for the sidebar's card, or null once paid. */
function useTrialDays(): number | null {
  const { access } = useAccess();
  return access && access.phase !== 'paid' ? access.daysLeft : null;
}

function Page(props: QuestionReviewProps) {
  const { wide } = useShell();
  return wide ? <QuestionReviewDesk {...props} /> : <QuestionReviewPhone {...props} />;
}

/** Real builds: the teacher's own question, its class and its answers from the API. */
function LiveReview({ id }: { id: number | null }) {
  const live = useLiveReview(id);
  const space = useTeacherSpace();
  const trialDays = useTrialDays();
  const home: FeedHome | null = space.home;
  if (!live.review || !home) {
    const error = live.error ?? space.error ?? (id == null ? new Error('That question was not found.') : null);
    return <NetworkStatus pending={live.pending || space.pending} error={error} />;
  }
  return <Page review={live.review} person={home.person} nav={home.nav} trialDays={trialDays} ops={live.ops} />;
}

/**
 * Q&A with Learners: a teacher's review of the answers to their School Network question, with the class's
 * progress, the key concepts the answers mention and private feedback on each answer. The sample build
 * shows the sample question for any link.
 */
export default function NetworkQuestionScreen() {
  const mock = useMemo(() => mockData(), []);
  const trialDays = useTrialDays();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!mock) {
    const n = Number(id);
    return <LiveReview id={Number.isInteger(n) && n > 0 ? n : null} />;
  }
  const space = mock.learner.teacherSpace;
  return <Page review={mock.learner.questionReview} person={space.person} nav={space.nav} trialDays={trialDays} />;
}
