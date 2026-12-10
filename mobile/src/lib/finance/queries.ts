import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { collectPages } from '@/lib/api/pages';
import { type SendRequest, type Submit, useSubmit } from '@/lib/api/use-submit';
import type { components } from '@/lib/api/schema';

import { type FeeItem, type FinanceSummary, type Invoice, type Payment } from './fees';

export type PaymentInput = components['schemas']['PaymentInput'];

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

/**
 * A finance write, sent once per press (useSubmit) with its Idempotency-Key, that refreshes the
 * finance queries when it lands. The API answers a repeat of a POST with the first answer
 * (internal/idempotency); the installment plan is a PUT that replaces the plan, so it sends none.
 */
function useFinanceSubmit<A, R>(send: SendRequest<A, R>): Submit<A, R> {
  const client = useQueryClient();
  return useSubmit(send, () => client.invalidateQueries({ queryKey: ['finance'] }));
}

export function useAddFeeItem() {
  return useFinanceSubmit(async (body: components['schemas']['FeeItemInput'], key) => {
    const { data, error } = await api.POST('/api/v1/finance/fee-items/', { params: { header: { 'Idempotency-Key': key } }, body });
    if (error || !data) fail(error, 'Could not add the fee.');
    return data;
  });
}

export function useGenerateInvoices() {
  return useFinanceSubmit(async (body: { class: number; fee_items: number[]; due_date?: string }, key) => {
    const { data, error } = await api.POST('/api/v1/finance/invoices/generate/', { params: { header: { 'Idempotency-Key': key } }, body });
    if (error || !data) fail(error, 'Could not create the invoices.');
    return data;
  });
}

/** Mobile money or card from a parent or student. One idempotency key per payment intent (useSubmit). */
export function useCheckout() {
  return useFinanceSubmit(async (body: PaymentInput, key) => {
    const { data, error } = await api.POST('/api/v1/finance/payments/checkout/', {
      params: { header: { 'Idempotency-Key': key } },
      body,
    });
    if (error || !data) fail(error, 'Could not start the payment.');
    return data;
  });
}

/**
 * The API held a cash or bank payment because the same amount was entered on the invoice in the
 * last 2 minutes (audit PV-001). The form asks, and resends with confirm_duplicate if it is meant.
 */
export class DuplicatePaymentError extends Error {
  constructor(
    readonly receipt: string,
    readonly recordedAt: string,
  ) {
    super(`This amount was recorded for this invoice a moment ago (${receipt}).`);
  }
}

/** Cash or bank recorded by finance staff. One idempotency key per payment intent (useSubmit). */
export function useRecordPayment() {
  return useFinanceSubmit(async (body: PaymentInput, key) => {
    const { data, error } = await api.POST('/api/v1/finance/payments/', {
      params: { header: { 'Idempotency-Key': key } },
      body,
    });
    if (error && 'receipt_number' in error && error.code === 'possible_duplicate') throw new DuplicatePaymentError(error.receipt_number, error.recorded_at);
    if (error || !data) fail(error, 'Could not record the payment.');
    return data;
  });
}

export type Reminders = components['schemas']['Reminders'];

/** In-app reminders to the families of learners in arrears; the API skips anyone reminded in the last day. */
export function useSendReminders() {
  return useFinanceSubmit(async (school: number, key): Promise<Reminders> => {
    const { data, error } = await api.POST('/api/v1/finance/reminders/', { params: { header: { 'Idempotency-Key': key } }, body: { school } });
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

/** A term's Fees & Finance figures from before the school's records, by measure; the page adds them to what it counts. */
export function useFeesBroughtForward(school: number | null, term: number | null) {
  return useQuery({
    queryKey: ['finance', 'brought-forward', school, term],
    enabled: school != null && term != null,
    queryFn: async (): Promise<Record<string, number>> => {
      const { data, error } = await api.GET('/api/v1/finance/brought-forward/', { params: { query: { school: school as number, term: term as number } } });
      if (error || !data) fail(error as { detail?: string } | undefined, "Could not load the term's figures.");
      return data.figures;
    },
  });
}

/** Replaces one term's plan; the API checks the shares add up to 100% and fall due in order. */
export function useSetInstallments() {
  return useFinanceSubmit(async (body: { school: number; term: number; items: { title: string; due_date: string; percent: number }[] }) => {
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
  return useFinanceSubmit(async (body: { school: number; name: string; percent: number; applies_to: 'tuition' | 'all'; budget_minor: number }, key) => {
    const { data, error } = await api.POST('/api/v1/finance/bursaries/', { params: { header: { 'Idempotency-Key': key } }, body });
    if (error || !data) fail(error as { detail?: string } | undefined, 'Could not create the bursary.');
    return data;
  });
}

/** Applies a bursary to one invoice: the API posts the adjustment and tells the family. */
export function useAwardBursary() {
  return useFinanceSubmit(async ({ bursary, invoice }: { bursary: number; invoice: number }, key) => {
    const { data, error } = await api.POST('/api/v1/finance/bursaries/{id}/awards/', { params: { path: { id: bursary }, header: { 'Idempotency-Key': key } }, body: { invoice } });
    if (error || !data) fail(error as { detail?: string } | undefined, 'Could not award the bursary.');
    return data;
  });
}

export type StudentLedger = components['schemas']['StudentLedger'];
export type LedgerExport = 'csv' | 'quickbooks' | 'xero';

/** A learner's fees ledger at a school for a term (the one under way when none is named). */
export function useStudentLedger(school: number | null, student: number | null, term: number | null) {
  return useQuery({
    queryKey: ['finance', 'ledger', school, student, term],
    enabled: school != null && student != null,
    queryFn: async (): Promise<StudentLedger> => {
      const query = { school: school ?? 0, ...(term ? { term } : {}) };
      const { data, error } = await api.GET('/api/v1/finance/students/{id}/ledger/', { params: { path: { id: student ?? 0 }, query } });
      if (error || !data) fail(error as { detail?: string } | undefined, 'Could not load the ledger.');
      return data;
    },
  });
}

/** The ledger as a CSV, or its double entries as a QuickBooks or Xero journal import. */
export async function fetchLedgerExport(school: number, student: number, term: number | null, format: LedgerExport): Promise<string> {
  const query = { school, format, ...(term ? { term } : {}) };
  const { data, error } = await api.GET('/api/v1/finance/students/{id}/ledger/export/', { params: { path: { id: student }, query }, parseAs: 'text' });
  if (error || data === undefined) fail(error as { detail?: string } | undefined, 'Could not export the ledger.');
  return data;
}

/** Waive part of an invoice for a stated reason; above UGX 500,000 the head teacher or deputy posts it. */
export function useAdjustInvoice() {
  return useFinanceSubmit(async (input: { invoice: number; amount_minor: number; reason: string }) => {
    const { data, error } = await api.POST('/api/v1/finance/invoices/{id}/adjust/', { params: { path: { id: input.invoice } }, body: { amount_minor: input.amount_minor, reason: input.reason } });
    if (error || !data) fail(error as { detail?: string } | undefined, 'Could not post the adjustment.');
    return data;
  });
}

/** Reverse a settled payment with a balancing journal; the invoice owes it again. */
export function useReversePayment() {
  return useFinanceSubmit(async (input: { payment: number; reason: string }): Promise<Payment> => {
    const { data, error } = await api.POST('/api/v1/finance/payments/{id}/reverse/', { params: { path: { id: input.payment } }, body: { reason: input.reason } });
    if (error || !data) fail(error as { detail?: string } | undefined, 'Could not reverse the payment.');
    return data;
  });
}

/** A two-week payment link for an invoice that still owes money, to send to whoever pays the fees. */
export function useIssuePayLink() {
  return useFinanceSubmit(async (invoice: number) => {
    const { data, error } = await api.POST('/api/v1/finance/invoices/{id}/pay-link/', { params: { path: { id: invoice } } });
    if (error || !data) fail(error as { detail?: string } | undefined, 'Could not make the payment link.');
    return data;
  });
}
