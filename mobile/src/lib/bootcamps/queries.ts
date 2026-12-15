import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

import type { ApiBootcamp, ApiBootcampSession } from './from-api';

function fail(error: { detail?: string } | undefined, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** Published bootcamps, or only the learner's own. */
export function useBootcamps(mine = false) {
  return useQuery({
    queryKey: ['bootcamps', mine ? 'mine' : 'all'],
    queryFn: async (): Promise<ApiBootcamp[]> => {
      const { data, error } = await api.GET('/api/v1/bootcamps/', { params: { query: mine ? { mine: '1' } : {} } });
      if (error || !data) fail(error, 'Could not load bootcamps.');
      return data.results;
    },
  });
}

/** The sessions of the learner's bootcamps from one Kampala day to another (included). */
export function useBootcampSessions(from: string, to: string) {
  return useQuery({
    queryKey: ['bootcamps', 'sessions', from, to],
    queryFn: async (): Promise<ApiBootcampSession[]> => {
      const { data, error } = await api.GET('/api/v1/bootcamps/sessions/', { params: { query: { from, to } } });
      if (error || !data) fail(error, 'Could not load bootcamp sessions.');
      return data.results;
    },
  });
}

/** Enrols in a bootcamp, paying from the wallet when it has a price. */
export function useEnrolBootcamp() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const { data, error } = await api.POST('/api/v1/bootcamps/{id}/enrol/', { params: { path: { id } } });
      if (error || !data) fail(error, 'Could not enrol.');
      return data;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['bootcamps'] });
      void client.invalidateQueries({ queryKey: ['wallet'] });
    },
  });
}

/** Opens a session's room and counts the learner as attending; returns the room's link. */
export function useJoinBootcampSession() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: number): Promise<string> => {
      const { data, error } = await api.POST('/api/v1/bootcamps/sessions/{id}/join/', { params: { path: { id } } });
      if (error || !data) fail(error, 'Could not open the session.');
      return data.meeting_link;
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: ['bootcamps', 'sessions'] }),
  });
}

/** The ids of the bootcamps the signed-in person saved with the heart on their pages. */
export function useSavedBootcamps(enabled: boolean) {
  return useQuery({
    queryKey: ['bootcamps', 'saved'],
    enabled,
    queryFn: async (): Promise<number[]> => {
      const { data, error } = await api.GET('/api/v1/bootcamps/saved/');
      if (error || !data) fail(error, 'Could not load your saved live classes.');
      return data.results;
    },
  });
}

/** Saves a bootcamp, or takes it off the saved list. */
export function useSaveBootcamp() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, save }: { id: number; save: boolean }) => {
      const params = { params: { path: { id } } };
      const { error } = save ? await api.PUT('/api/v1/bootcamps/{id}/save/', params) : await api.DELETE('/api/v1/bootcamps/{id}/save/', params);
      if (error) fail(error, save ? 'Could not save this live class.' : 'Could not remove it from your saved live classes.');
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: ['bootcamps', 'saved'] }),
  });
}
