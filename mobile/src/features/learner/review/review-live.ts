/** Reviewing classmates' work on the Go API. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

export type ReviewPageData = components['schemas']['PeerReviewPage'];
export type PeerAnswer = components['schemas']['PeerReviewAnswers'][number]['answer'];

export interface ReviewGiven {
  readonly strengths: string;
  readonly improve: string;
  readonly criteria: Readonly<Record<string, PeerAnswer>>;
}

/** What a learner can say about a criterion, with the words they read. None is a mark. */
export const PEER_ANSWERS: readonly { readonly answer: PeerAnswer; readonly label: string }[] = [
  { answer: 'yes', label: 'Yes' },
  { answer: 'partly', label: 'Partly' },
  { answer: 'not_yet', label: 'Not yet' },
];

export const peerAnswerLabel = (answer: PeerAnswer): string => PEER_ANSWERS.find((a) => a.answer === answer)?.label ?? '';

export const reviewKey = (ref: string) => ['learner', 'peer-review', ref] as const;

const failed = (error: unknown, otherwise: string) => new Error((error as { detail?: string } | undefined)?.detail ?? otherwise);

export function usePeerReview(ref: string, asked = true) {
  return useQuery({
    queryKey: reviewKey(ref),
    enabled: asked,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/assignments/{ref}/peer-review/', { params: { path: { ref } } });
      if (!data) throw failed(error, 'Could not open the reviews. Please try again.');
      return data;
    },
  });
}

/** Opens the next classmate's work. */
export function useOpenReview(ref: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await api.POST('/api/v1/learner/assignments/{ref}/peer-review/', { params: { path: { ref } } });
      if (!data) throw failed(error, 'Could not open a classmate’s work. Please try again.');
      return data;
    },
    onSuccess: (page) => client.setQueryData(reviewKey(ref), page),
  });
}

export function useGiveReview(ref: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, review }: { id: number; review: ReviewGiven }) => {
      const { data, error } = await api.PUT('/api/v1/learner/assignments/{ref}/peer-review/{id}/', { params: { path: { ref, id } }, body: { ...review, criteria: { ...review.criteria } } });
      if (!data) throw failed(error, 'Could not send your review. Please try again.');
      return data;
    },
    onSuccess: (page) => client.setQueryData(reviewKey(ref), page),
  });
}
