import { api } from '@/lib/api/client';

import type { Payer } from './areas';

const FAILED = 'Your request for more time was not sent. Please try again.';

/** Asks Maple for more time on a free month or plan, and answers what to tell the person: sent with its reference, or why not. */
export async function askForExtension(payer: Payer): Promise<string> {
  try {
    const { data, error } = await api.POST('/api/v1/access/extension/', { body: { payer } });
    if (!data) return (error as { detail?: string } | undefined)?.detail ?? FAILED;
    return `We’ve sent your request for more time to Maple’s support team. Your reference is ${data.ticket_ref}.`;
  } catch {
    return FAILED;
  }
}
