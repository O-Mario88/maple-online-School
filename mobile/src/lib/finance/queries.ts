import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { collectPages } from '@/lib/api/pages';
import type { components } from '@/lib/api/schema';

import { newIdempotencyKey, type FeeItem, type FinanceSummary, type Invoice, type Payment } from './fees';

type PaymentInput = components['schemas']['PaymentInput'];

function fail(error: { detail?: string } | undefined, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** Invoices the person can see: their own or their children's, or their schools' for finance staff. */
export function useInvoices() {
  return useQuery({
    queryKey: ['finance', 'invoices'],
    queryFn: async (): Promise<Invoice[]> => {
      const { data, error } = await api.GET('/api/v1/finance/invoices/');
      if (error || !data) fail(error, 'Could not load invoices.');
      return data.results;
    },
  });
}

export type Statement = components['schemas']['Statement'];

/** Every invoice of one school (finance staff), across all pages. */
export function useSchoolInvoices(school: number | null) {
  return useQuery({
    queryKey: ['finance', 'invoices', 'school', school],
    enabled: school != null,
    queryFn: async (): Promise<Invoice[]> => {
      const all = await collectPages(async (page) => {
        const { data, error } = await api.GET('/api/v1/finance/invoices/', { params: { query: { page } } });
        if (error || !data) fail(error, 'Could not load invoices.');
        return data;
      });
      return all.filter((i) => i.school === school);
    },
  });
}

/** One learner's running fees statement at a school. */
export function useStatement(student: number | null, school: number | null) {
  return useQuery({
    queryKey: ['finance', 'statement', student, school],
    enabled: student != null && school != null,
    queryFn: async (): Promise<Statement> => {
      const { data, error } = await api.GET('/api/v1/finance/students/{id}/statement/', { params: { path: { id: student ?? 0 }, query: { school: school ?? 0 } } });
      if (error || !data) fail(error as { detail?: string } | undefined, 'Could not load the statement.');
      return data;
    },
  });
}

/** Cancel an unpaid invoice; the API posts a reversing journal and refuses one that has payments. */
export function useVoidInvoice() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: number): Promise<Invoice> => {
      const { data, error } = await api.POST('/api/v1/finance/invoices/{id}/void/', { params: { path: { id } } });
      if (error || !data) fail(error as { detail?: string } | undefined, 'Could not cancel the invoice.');
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['finance'] }),
  });
}

/** The school's journal as CSV text, for QuickBooks, Xero or a spreadsheet. */
export async function fetchJournalCsv(school: number): Promise<string> {
  const { data, error } = await api.GET('/api/v1/finance/export.csv', { params: { query: { school } }, parseAs: 'text' });
  if (error || data === undefined) fail(error as { detail?: string } | undefined, 'Could not export the journal.');
  return data;
}

export function useSummary(school: number | null) {
  return useQuery({
    queryKey: ['finance', 'summary', school],
    enabled: school != null,
    queryFn: async (): Promise<FinanceSummary> => {
      const { data, error } = await api.GET('/api/v1/finance/summary/', { params: { query: { school: school as number } } });
      if (error || !data) fail(error, 'Could not load the fees summary.');
      return data;
    },
  });
}

export function useFeeItems(school: number | null) {
  return useQuery({
    queryKey: ['finance', 'fee-items', school],
    enabled: school != null,
    queryFn: async (): Promise<FeeItem[]> => {
      const { data, error } = await api.GET('/api/v1/finance/fee-items/', { params: { query: { school: school as number } } });
      if (error || !data) fail(error, 'Could not load fee items.');
      return data.results;
    },
  });
}

/** Every payment at one school (finance staff), newest first, across all pages. */
export function useSchoolPayments(school: number | null) {
  return useQuery({
    queryKey: ['finance', 'payments', 'school', school],
    enabled: school != null,
    queryFn: async (): Promise<Payment[]> =>
      collectPages(async (page) => {
        const { data, error } = await api.GET('/api/v1/finance/payments/', { params: { query: { school: school as number, page } } });
        if (error || !data) fail(error as { detail?: string } | undefined, 'Could not load payments.');
        return data;
      }),
  });
}

/** Watches one payment until the provider confirms or fails it. */
export function usePayment(id: number | null) {
  return useQuery({
    queryKey: ['finance', 'payment', id],
    enabled: id != null,
    refetchInterval: (query) => (query.state.data?.status === 'pending' ? 3000 : false),
    queryFn: async (): Promise<Payment> => {
      const { data, error } = await api.GET('/api/v1/finance/payments/{id}/', { params: { path: { id: id as number } } });
      if (error || !data) fail(error, 'Could not load the payment.');
      return data;
    },
  });
}

function useFinanceMutation<TArgs, TResult>(run: (args: TArgs) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: run, onSuccess: () => client.invalidateQueries({ queryKey: ['finance'] }) });
}

export function useAddFeeItem() {
  return useFinanceMutation(async (body: components['schemas']['FeeItemInput']) => {
    const { data, error } = await api.POST('/api/v1/finance/fee-items/', { body });
    if (error || !data) fail(error, 'Could not add the fee.');
    return data;
  });
}

export function useGenerateInvoices() {
  return useFinanceMutation(async (body: { class: number; fee_items: number[]; due_date?: string }) => {
    const { data, error } = await api.POST('/api/v1/finance/invoices/generate/', { body });
    if (error || !data) fail(error, 'Could not create the invoices.');
    return data;
  });
}

/** Mobile money or card from a parent or student. One idempotency key per tap. */
export function useCheckout() {
  return useFinanceMutation(async (body: PaymentInput) => {
    const { data, error } = await api.POST('/api/v1/finance/payments/checkout/', {
      params: { header: { 'Idempotency-Key': newIdempotencyKey() } },
      body,
    });
    if (error || !data) fail(error, 'Could not start the payment.');
    return data;
  });
}

/** Cash or bank recorded by finance staff. */
export function useRecordPayment() {
  return useFinanceMutation(async (body: PaymentInput) => {
    const { data, error } = await api.POST('/api/v1/finance/payments/', {
      params: { header: { 'Idempotency-Key': newIdempotencyKey() } },
      body,
    });
    if (error || !data) fail(error, 'Could not record the payment.');
    return data;
  });
}

export type Reminders = components['schemas']['Reminders'];

/** In-app reminders to the families of learners in arrears; the API skips anyone reminded in the last day. */
export function useSendReminders() {
  return useFinanceMutation(async (school: number): Promise<Reminders> => {
    const { data, error } = await api.POST('/api/v1/finance/reminders/', { body: { school } });
    if (error || !data) fail(error as { detail?: string } | undefined, 'Could not send the reminders.');
    return data;
  });
}

export type Installment = components['schemas']['Installment'];
export type Bursary = components['schemas']['Bursary'];

/** A school's installment plans, every term's. */
export function useInstallments(school: number | null) {
  return useQuery({
    queryKey: ['finance', 'installments', school],
    enabled: school != null,
    queryFn: async (): Promise<Installment[]> => {
      const { data, error } = await api.GET('/api/v1/finance/installments/', { params: { query: { school: school as number } } });
      if (error || !data) fail(error as { detail?: string } | undefined, 'Could not load the installment plan.');
      return data.results;
    },
  });
}

/** Replaces one term's plan; the API checks the shares add up to 100% and fall due in order. */
export function useSetInstallments() {
  return useFinanceMutation(async (body: { school: number; term: number; items: { title: string; due_date: string; percent: number }[] }) => {
    const { data, error } = await api.PUT('/api/v1/finance/installments/', { body });
    if (error || !data) fail(error as { detail?: string } | undefined, 'Could not save the plan.');
    return data.results;
  });
}

export function useBursaries(school: number | null) {
  return useQuery({
    queryKey: ['finance', 'bursaries', school],
    enabled: school != null,
    queryFn: async (): Promise<Bursary[]> => {
      const { data, error } = await api.GET('/api/v1/finance/bursaries/', { params: { query: { school: school as number } } });
      if (error || !data) fail(error as { detail?: string } | undefined, 'Could not load the bursaries.');
      return data.results;
    },
  });
}

export function useCreateBursary() {
  return useFinanceMutation(async (body: { school: number; name: string; percent: number; applies_to: 'tuition' | 'all'; budget_minor: number }) => {
    const { data, error } = await api.POST('/api/v1/finance/bursaries/', { body });
    if (error || !data) fail(error as { detail?: string } | undefined, 'Could not create the bursary.');
    return data;
  });
}

/** Applies a bursary to one invoice: the API posts the adjustment and tells the family. */
export function useAwardBursary() {
  return useFinanceMutation(async ({ bursary, invoice }: { bursary: number; invoice: number }) => {
    const { data, error } = await api.POST('/api/v1/finance/bursaries/{id}/awards/', { params: { path: { id: bursary } }, body: { invoice } });
    if (error || !data) fail(error as { detail?: string } | undefined, 'Could not award the bursary.');
    return data;
  });
}
