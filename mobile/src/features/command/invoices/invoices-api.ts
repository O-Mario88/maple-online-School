/**
 * Maple's own invoices, for its admins: the list with its figures (GET /api/v1/command/invoices/), and raising an
 * invoice, issuing a draft, recording a payment received and issuing a credit note. Each action answers with the API's
 * refusal, if any, in its own words, and reloads the list when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

export type NewInvoice = components['schemas']['MapleInvoiceNew'];
export type NewPayment = components['schemas']['MapleInvoicePaymentNew'];
export type NewCredit = components['schemas']['MapleCreditNoteNew'];

const KEY = ['command', 'invoices'] as const;
const LOAD_FAILED = 'Could not load Maple’s invoices.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useMapleInvoices() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/invoices/');
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

/** What an admin does to Maple's invoices; each resolves to the refusal to show, or nothing when it went through. */
export interface InvoiceActions {
  raise: (invoice: NewInvoice) => Promise<string | undefined>;
  issue: (number: string) => Promise<string | undefined>;
  pay: (number: string, payment: NewPayment) => Promise<string | undefined>;
  credit: (number: string, note: NewCredit) => Promise<string | undefined>;
}

export function useInvoiceActions(): InvoiceActions {
  const client = useQueryClient();
  const done = async (answer: Promise<{ error?: unknown; response: Response }>) => {
    try {
      const { error, response } = await answer;
      if (error || !response.ok) return problem(error);
    } catch {
      return SEND_FAILED;
    }
    await client.invalidateQueries({ queryKey: KEY });
    return undefined;
  };
  const path = (number: string) => ({ params: { path: { number } } });
  return {
    raise: (invoice) => done(api.POST('/api/v1/command/invoices/', { body: invoice })),
    issue: (number) => done(api.POST('/api/v1/command/invoices/{number}/issue/', path(number))),
    pay: (number, payment) => done(api.POST('/api/v1/command/invoices/{number}/payments/', { ...path(number), body: payment })),
    credit: (number, note) => done(api.POST('/api/v1/command/invoices/{number}/credits/', { ...path(number), body: note })),
  };
}
