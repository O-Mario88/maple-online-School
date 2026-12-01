import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

import type { ApiBooking, ApiTutor, ApiWallet } from './from-api';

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

/** The person's rescue sessions, as learner or tutor. */
export function useRescueBookings() {
  return useQuery({
    queryKey: ['tutoring', 'bookings'],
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
 * Books a rescue starting now, paid from the wallet. One key per booking attempt, so a double tap
 * books (and charges) once; the API explains when the wallet is short.
 */
export function useBookRescue() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ tutor, key }: { tutor: number; key: string }): Promise<ApiBooking> => {
      const { data, error } = await api.POST('/api/v1/tutoring/bookings/', { params: { header: { 'Idempotency-Key': key } }, body: { tutor } });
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
    onSuccess: () => client.invalidateQueries({ queryKey: ['tutoring', 'bookings'] }),
  });
}
