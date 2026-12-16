/**
 * Maple's own invoices, for its admins: the page (GET /api/v1/command/invoices/), and raising an invoice, issuing a
 * draft, recording a payment received, issuing a credit note, sending a reminder, making a payment link and fetching
 * the PDF. Each action answers with the API's refusal in its own words, or the invoice as it now stands, and reloads
 * the page when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

export type NewInvoice = components['schemas']['MapleInvoiceNew'];
export type NewPayment = components['schemas']['MapleInvoicePaymentNew'];
export type NewCredit = components['schemas']['MapleCreditNoteNew'];
export type ApiInvoice = components['schemas']['MapleInvoice'];

const KEY = ['command', 'invoices'] as const;
const LOAD_FAILED = 'Could not load Maple’s invoices.';
export const SEND_FAILED = 'That didn’t go through. Please try again.';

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

/** The API's refusal, or the invoice as it now stands. */
export interface Answer<T = ApiInvoice> {
  error?: string;
  data?: T;
}

/** What an admin does to Maple's invoices through the API. */
export interface InvoiceActions {
  raise: (invoice: NewInvoice) => Promise<Answer>;
  issue: (number: string) => Promise<Answer>;
  pay: (number: string, payment: NewPayment) => Promise<Answer>;
  credit: (number: string, note: NewCredit) => Promise<Answer>;
  remind: (number: string) => Promise<Answer>;
  link: (number: string) => Promise<Answer<{ url: string; path: string }>>;
  pdf: (number: string) => Promise<Answer<ArrayBuffer>>;
}

export function useInvoiceActions(): InvoiceActions {
  const client = useQueryClient();
  const done = async <T,>(answer: Promise<{ data?: T; error?: unknown; response: Response }>, reload = true): Promise<Answer<T>> => {
    try {
      const { data, error, response } = await answer;
      if (error || !response.ok || data === undefined) return { error: problem(error) };
      if (reload) await client.invalidateQueries({ queryKey: KEY });
      return { data };
    } catch {
      return { error: SEND_FAILED };
    }
  };
  const path = (number: string) => ({ params: { path: { number } } });
  return {
    raise: (invoice) => done(api.POST('/api/v1/command/invoices/', { body: invoice })),
    issue: (number) => done(api.POST('/api/v1/command/invoices/{number}/issue/', path(number))),
    pay: (number, payment) => done(api.POST('/api/v1/command/invoices/{number}/payments/', { ...path(number), body: payment })),
    credit: (number, note) => done(api.POST('/api/v1/command/invoices/{number}/credits/', { ...path(number), body: note })),
    remind: (number) => done(api.POST('/api/v1/command/invoices/{number}/remind/', path(number))),
    link: (number) => done(api.POST('/api/v1/command/invoices/{number}/link/', path(number))),
    pdf: (number) => done(api.GET('/api/v1/command/invoices/{number}/pdf/', { ...path(number), parseAs: 'arrayBuffer' }), false),
  };
}
