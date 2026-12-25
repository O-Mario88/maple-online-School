import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

import type { ApiBooking, ApiOpenTutoring, ApiTutor, ApiWallet } from './from-api';

function fail(error: { detail?: string } | undefined, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** Tutors taking Homework Rescue sessions now, most reviewed first. */
export function useTutors() {
  return useQuery({
    queryKey: ['tutoring', 'tutors'],
    queryFn: async (): Promise<ApiTutor[]> => {
      const { data, error } = await api.GET('/api/v1/tutoring/tutors/');
      if (error || !data) fail(error, 'Could not load tutors.');
      return data.results;
    },
  });
}

/** The tutoring sessions teachers opened that a learner can enrol in; none for anyone else, who can't enrol. */
export function useOpenTutoring(learner: boolean) {
  return useQuery({
    queryKey: ['tutoring', 'open', learner],
    queryFn: async (): Promise<ApiOpenTutoring[]> => {
      if (!learner) return [];
      const { data, error } = await api.GET('/api/v1/tutoring/sessions/');
      if (error || !data) fail(error, 'Could not load tutoring sessions.');
      return data.results;
    },
  });
}

/** Mobile money, or a card, that pays for a session there and then (nothing is held in a wallet). */
export type TutoringPay = { method: 'mtn_momo' | 'airtel_money'; phone: string };

/** How often to look again while a payment waits to be approved on the payer's phone. */
const PAYMENT_POLL_MS = 5000;

/** The person's tutoring and rescue sessions, as learner or tutor; looked at again while a payment is waiting. */
export function useRescueBookings() {
  return useQuery({
    queryKey: ['tutoring', 'bookings'],
    refetchInterval: (query) => (query.state.data?.some((b) => b.status === 'awaiting_payment') ? PAYMENT_POLL_MS : false),
    queryFn: async (): Promise<ApiBooking[]> => {
      const { data, error } = await api.GET('/api/v1/tutoring/bookings/');
      if (error || !data) fail(error, 'Could not load your sessions.');
      return data.results;
    },
  });
}

/** The person's Maple wallet. */
export function useWallet() {
  return useQuery({
    queryKey: ['wallet'],
    queryFn: async (): Promise<ApiWallet> => {
      const { data, error } = await api.GET('/api/v1/wallet/');
      if (error || !data) fail(error, 'Could not load your wallet.');
      return data;
    },
  });
}

/**
 * Books a rescue paid by mobile money: the booking waits until the payer approves the payment on their
 * phone, then starts. One key per booking attempt, so a double tap books (and charges) once.
 */
export function useBookRescue() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ tutor, key, pay }: { tutor: number; key: string; pay: TutoringPay }): Promise<ApiBooking> => {
      const { data, error } = await api.POST('/api/v1/tutoring/bookings/', {
        params: { header: { 'Idempotency-Key': key } },
        body: { tutor, method: pay.method, phone: pay.phone },
      });
      if (error || !data) fail(error, 'Could not book the session.');
      return data;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['tutoring', 'bookings'] });
      void client.invalidateQueries({ queryKey: ['wallet'] });
    },
  });
}


/** A tutor sets the time of a session a parent booked (`startsAt` is an ISO time), or declines it (refunded in full). */
export function useAnswerRequest() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, startsAt }: { id: number; startsAt?: string }): Promise<ApiBooking> => {
      const { data, error } = startsAt
        ? await api.POST('/api/v1/tutoring/bookings/{id}/schedule/', { params: { path: { id } }, body: { starts_at: startsAt } })
        : await api.POST('/api/v1/tutoring/bookings/{id}/decline/', { params: { path: { id } } });
      if (error || !data) fail(error, 'Could not save that. Please try again.');
      return data;
    },
    // Any answer or refusal can change what waits, so the teacher's home and calendar are read again too.
    onSettled: () => Promise.all([['tutoring', 'bookings'], ['teacher']].map((queryKey) => client.invalidateQueries({ queryKey }))),
  });
}

/** What a learner sends to book one of a teacher's open times. */
export type TimeBooking = { tutor: number; mode: 'one' | 'group'; at: string; method: 'mtn_momo' | 'airtel_money' | 'card'; phone: string };

/**
 * Books one of a teacher's open times, a 1:1 or a seat in their group class, paid by mobile money or card: the
 * booking waits until the payer approves the payment, then it is booked at its time. One key per attempt.
 */
export function useBookTime() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ key, ...b }: TimeBooking & { key: string }): Promise<ApiBooking> => {
      const { data, error } = await api.POST('/api/v1/tutoring/times/', {
        params: { header: { 'Idempotency-Key': key } },
        body: { tutor: b.tutor, mode: b.mode, starts_at: b.at, method: b.method, ...(b.method === 'card' ? {} : { phone: b.phone }) },
      });
      if (error || !data) fail(error, 'Could not book the session.');
      return data;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['tutoring', 'bookings'] });
      void client.invalidateQueries({ queryKey: ['tutoring', 'open'] });
      void client.invalidateQueries({ queryKey: ['storefront'] });
    },
  });
}

/** Pays for a booking still waiting to be paid: a place the teacher invited the learner to, or a failed payment. */
export function usePayBooking() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, method, phone }: { id: number; method: TimeBooking['method']; phone: string }): Promise<ApiBooking> => {
      const { data, error } = await api.POST('/api/v1/tutoring/bookings/{id}/pay/', {
        params: { path: { id } },
        body: { method, ...(method === 'card' ? {} : { phone }) },
      });
      if (error || !data) fail(error, 'Could not start the payment.');
      return data;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['tutoring', 'bookings'] });
    },
  });
}
