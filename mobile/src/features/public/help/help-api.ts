/** The help centre from the API (GET /api/v1/site/help/), for real builds of /help. */
import { useMutation, useQuery } from '@tanstack/react-query';

import { api, API_URL, session } from '@/lib/api/client';
import { isServed } from '@/lib/served';

import { helpFromApi, statusFromApi } from './help';

const STALE_MS = 5 * 60_000;

export function useHelp() {
  return useQuery({
    queryKey: ['site', 'help'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/site/help/');
      if (error || !data) throw new Error('Could not load help.');
      return {
        topics: helpFromApi(data, (href) => isServed(href as Parameters<typeof isServed>[0])),
        status: statusFromApi(data),
        whatsapp: data.whatsapp ?? null,
      };
    },
    staleTime: STALE_MS,
  });
}

/**
 * "Chat with support on WhatsApp": asks support to message the signed-in account on WhatsApp
 * (POST /api/v1/shared/whatsapp-support/, a ticket in Command's Support & Escalations). Fails with the
 * API's words, such as when the account has no phone number yet.
 */
export function useAskWhatsApp() {
  return useMutation({
    mutationFn: async () => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/shared/whatsapp-support/`, { method: 'POST', headers: { Accept: 'application/json' } }));
      const body = (await res.json().catch(() => ({}))) as { ticket_ref?: string; detail?: string };
      if (!res.ok || !body.ticket_ref) throw new Error(body.detail ?? 'Support didn’t get your request. Please try again.');
      return body.ticket_ref;
    },
  });
}
