/**
 * Maple's Tax & Compliance, for its admins: the page for a month (GET /api/v1/command/tax/) and every control on it.
 * Each action answers with the API's refusal in its own words, or with what it did, and reloads the page when it went
 * through. A filed return and the VAT certificate go up as PDFs in a form, as the archive keeps them.
 */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api, API_URL, session } from '@/lib/api/client';
import { addFile } from '@/lib/form-file';
import type { PickedFile } from '@/lib/pick-file';

const KEY = ['command', 'tax'] as const;
const LOAD_FAILED = 'Could not load Tax & Compliance.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useMapleTax(month: string | null) {
  return useQuery({
    queryKey: [...KEY, month ?? 'now'],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/tax/', { params: { query: month ? { month } : {} } });
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export interface Sent<T = undefined> {
  error?: string;
  data?: T;
}

export interface TaxActions {
  sync: (month: string) => Promise<Sent<{ submitted: number; failed: number }>>;
  resend: (reference: string) => Promise<Sent<{ efris_receipt?: string | null }>>;
  payVAT: (month: string, prn: string, paidOn: string) => Promise<Sent<{ amount_ugx: number }>>;
  fileReturn: (id: number, reference: string, amount: number, receipt: PickedFile) => Promise<Sent>;
  verifyReturn: (id: number) => Promise<Sent>;
  registerVAT: (tin: string, from: string, certificate: PickedFile) => Promise<Sent>;
  verifyVAT: () => Promise<Sent>;
  document: (id: string) => Promise<Sent<ArrayBuffer>>;
  saleDocument: (reference: string, kind: 'invoice' | 'efris') => Promise<Sent<ArrayBuffer>>;
}

export function useTaxActions(): TaxActions {
  const client = useQueryClient();
  return useMemo<TaxActions>(() => {
    const reload = () => client.invalidateQueries({ queryKey: KEY });
    const send = async <T,>(answer: Promise<{ data?: T; error?: unknown; response: Response }>, again = true): Promise<Sent<T>> => {
      try {
        const { data, error, response } = await answer;
        if (error || !response.ok || data === undefined) return { error: problem(error) };
        if (again) await reload();
        return { data };
      } catch {
        return { error: SEND_FAILED };
      }
    };
    // A form with a PDF, sent as the signed-in admin.
    const upload = async (path: string, fields: Readonly<Record<string, string>>, file: PickedFile): Promise<Sent> => {
      try {
        const form = new FormData();
        for (const [k, v] of Object.entries(fields)) form.append(k, v);
        addFile(form, 'file', file.blob, file.name);
        const res = await session.fetch(new Request(`${API_URL.replace(/\/+$/, '')}${path}`, { method: 'POST', body: form }));
        if (!res.ok) return { error: problem(await res.json().catch(() => undefined)) };
        await reload();
        return {};
      } catch {
        return { error: SEND_FAILED };
      }
    };
    return {
      sync: (month) => send(api.POST('/api/v1/command/tax/efris/sync/', { body: { month } })),
      resend: (reference) => send(api.POST('/api/v1/command/tax/transactions/{reference}/efris/', { params: { path: { reference } } })),
      payVAT: (month, prn, paidOn) => send(api.POST('/api/v1/command/tax/vat/{month}/remit/', { params: { path: { month } }, body: { prn, paid_on: paidOn } })),
      fileReturn: (id, reference, amount, receipt) =>
        upload(`/api/v1/command/tax-obligations/${id}/filing/`, { filing_reference: reference, filed_amount_ugx: String(amount), nil_return: String(amount === 0) }, receipt),
      verifyReturn: async (id) => ({ error: (await send(api.POST('/api/v1/command/tax-obligations/{id}/verify/', { params: { path: { id } } }))).error }),
      registerVAT: (tin, from, certificate) => upload('/api/v1/command/tax/vat-registration/', { tin, effective_from: from }, certificate),
      verifyVAT: async () => ({ error: (await send(api.POST('/api/v1/command/tax/vat-registration/verify/'))).error }),
      document: (id) => send(api.GET('/api/v1/command/tax/documents/{id}/', { params: { path: { id } }, parseAs: 'arrayBuffer' }), false),
      saleDocument: (reference, kind) =>
        send(api.GET('/api/v1/command/tax/transactions/{reference}/documents/{kind}/', { params: { path: { reference, kind } }, parseAs: 'arrayBuffer' }), false),
    };
  }, [client]);
}
