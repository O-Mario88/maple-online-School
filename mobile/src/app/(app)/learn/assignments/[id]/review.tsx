import { Redirect, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { MAIN_ID } from '@/components/shell/skip-target';
import { Button, ErrorText, Loading, Type } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import { useGiveReview, useOpenReview, usePeerReview } from '@/features/learner/review/review-live';
import { ReviewPage } from '@/features/learner/review/ReviewPage';
import { usePageName } from '@/lib/auth/after-sign-in';
import { mockData } from '@/lib/mock';

function LiveReview({ id }: { id: string }) {
  const { data, error, isFetching, refetch } = usePeerReview(id);
  const opening = useOpenReview(id);
  const giving = useGiveReview(id);
  usePageName(`/learn/assignments/${id}/review`, data && `Peer review: ${data.title}`);
  if (data) {
    const actions = {
      open: () => opening.mutate(),
      give: (review: number, said: Parameters<typeof giving.mutate>[0]['review']) => giving.mutate({ id: review, review: said }),
      busy: opening.isPending || giving.isPending,
      error: (data.work ? giving.error : opening.error)?.message ?? null,
    };
    return <ReviewPage page={data} assignment={id} actions={actions} />;
  }
  return (
    <View style={styles.state} role="main" nativeID={MAIN_ID}>
      {error ? (
        <>
          <Type role="sectionTitle" pageTitle>
            This review can’t be opened
          </Type>
          <ErrorText message={error.message} />
          <Button label="Try again" busy={isFetching} onPress={() => void refetch()} />
        </>
      ) : (
        <Loading label="Opening the review" />
      )}
    </View>
  );
}

/** A classmate's work for the learner to review. The sample has no classmates' answers, so it opens the work itself. */
export default function PeerReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return mockData() ? <Redirect href={{ pathname: '/learn/assignments/[id]', params: { id: String(id) } }} /> : <LiveReview id={String(id)} />;
}

const styles = StyleSheet.create({
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Space.sm, padding: Space.xl, backgroundColor: Maple.canvas },
});
