/**
 * The real Fees & learning progress page's calls to the Go API: the child's term (mastery), their invoices, the term
 * invoice's payments and the PDFs a family downloads (finance).
 */
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { collectPages } from '@/lib/api/pages';
import { saveFile } from '@/lib/files/save-file';
import type { Invoice, Payment } from '@/lib/finance/fees';

import type { MonthlyReport, TermProgress } from './fees-data';

function fail(error: { detail?: string } | undefined, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** The child's term from their records (term undefined: the one under way). */
export function useTermProgress(child: number | undefined, term: number | undefined) {
  return useQuery({
    queryKey: ['family', 'term-progress', child, term],
    enabled: child !== undefined,
    queryFn: async (): Promise<TermProgress> => {
      const { data, error } = await api.GET('/api/v1/parent/children/{id}/term-progress/', {
        params: { path: { id: child as number }, query: term ? { term } : {} },
      });
      if (error || !data) fail(error, 'Could not read your child’s term.');
      return data;
    },
  });
}

/** The child's report for this month ("Your Investment in Learning"). */
export function useMonthlyReport(child: number | undefined) {
  return useQuery({
    queryKey: ['family', 'monthly-report', child],
    enabled: child !== undefined,
    queryFn: async (): Promise<MonthlyReport> => {
      const { data, error } = await api.GET('/api/v1/parent/children/{id}/monthly-report/', { params: { path: { id: child as number } } });
      if (error || !data) fail(error, 'Could not read your child’s month.');
      return data;
    },
  });
}

/** Every invoice of the child's, across all pages. */
export function useChildInvoices(child: number | undefined) {
  return useQuery({
    queryKey: ['finance', 'invoices', 'student', child],
    enabled: child !== undefined,
    queryFn: async (): Promise<Invoice[]> =>
      collectPages(async (page) => {
        const { data, error } = await api.GET('/api/v1/finance/invoices/', { params: { query: { page, student: child } } });
        if (error || !data) fail(error, 'Could not load the fees.');
        return data;
      }),
  });
}

/** The invoice's settled payments, newest first. */
export function useInvoicePayments(invoice: number | undefined) {
  return useQuery({
    queryKey: ['finance', 'invoices', invoice, 'payments'],
    enabled: invoice !== undefined,
    queryFn: async (): Promise<Payment[]> => {
      const { data, error } = await api.GET('/api/v1/finance/invoices/{id}/payments/', { params: { path: { id: invoice as number } } });
      if (error || !data) fail(error, 'Could not load the payments.');
      return data.results;
    },
  });
}

type Pdf = { data?: ArrayBuffer; error?: { detail?: string } };

async function save(name: string, fetch: () => Promise<Pdf>): Promise<string | undefined> {
  try {
    const { data, error } = await fetch();
    if (!data) return error?.detail ?? `Couldn’t download ${name}. Please try again.`;
    return await saveFile(`${name}.pdf`, data, 'application/pdf');
  } catch {
    return `Couldn’t download ${name}. Please try again.`;
  }
}

const byId = (id: number) => ({ params: { path: { id } }, parseAs: 'arrayBuffer' as const });

/** Each download saves the PDF and answers why it couldn't, if it couldn't. */
export const feesPdfs = {
  invoice: (id: number, number: string) => save(number, () => api.GET('/api/v1/finance/invoices/{id}/pdf/', byId(id)) as Promise<Pdf>),
  receipts: (id: number, number: string) => save(`${number}-receipts`, () => api.GET('/api/v1/finance/invoices/{id}/receipts/', byId(id)) as Promise<Pdf>),
  receipt: (id: number) => save(`receipt-${id}`, () => api.GET('/api/v1/finance/payments/{id}/receipt/', byId(id)) as Promise<Pdf>),
  statement: (student: number, school: number) =>
    save(`statement-${student}`, () =>
      api.GET('/api/v1/finance/students/{id}/statement/pdf/', { params: { path: { id: student }, query: { school } }, parseAs: 'arrayBuffer' }) as Promise<Pdf>,
    ),
};
