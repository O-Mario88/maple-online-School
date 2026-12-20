/**
 * Extended live Go API hooks for School Admin / Bursar Books:
 * - Expenses (api/internal/schoolbooks/expenses.go)
 * - Suppliers / Vendors & Payables Aging (api/internal/schoolbooks/suppliers.go)
 * - School Tax Profile, Staff Register & Payroll Runs (api/internal/schoolbooks/payroll*.go)
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof body?.detail === 'string' && body.detail.trim() ? body.detail : fallback;
    throw new Error(detail);
  }
  return body as T;
}

const booksPrefix = (school: number) => `${API_URL}/api/v1/schools/${school}/books`;
const booksRootKey = (school: number) => ['school', school, 'books'] as const;

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

export interface SchoolExpense {
  id: number;
  number: string;
  date: string;
  account: string;
  account_name: string;
  description: string;
  amount_minor: number;
  method: 'cash' | 'bank' | 'mobile_money' | 'cheque' | 'card';
  paid_from: string;
  paid_from_name: string;
  supplier: number;
  payee: string;
  department: string;
  campus: string;
  repeat: string;
  status: string;
  receipt: string;
  needs_approval: boolean;
  created_by: string;
  approved_by: string;
  approved_at: string | null;
  rejected_by: string;
  rejection: string;
  posted_at: string | null;
}

export interface CreateExpenseInput {
  date: string;
  account: string;
  description: string;
  amount_minor: number;
  method: 'cash' | 'bank' | 'mobile_money' | 'cheque' | 'card';
  paid_from: string;
  supplier?: number;
  payee: string;
  department?: string;
  campus?: string;
  repeat?: '' | 'monthly';
  status?: 'draft' | 'pending';
}

export function useSchoolExpenses(school: number) {
  return useQuery({
    queryKey: [...booksRootKey(school), 'expenses'],
    queryFn: async () => {
      const res = await session.fetch(new Request(`${booksPrefix(school)}/expenses/`, { method: 'GET' }));
      const data = await readJson<{ results: SchoolExpense[] }>(res, 'Could not load school expenses.');
      return data.results ?? [];
    },
  });
}

export function useExpenseActions(school: number) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: booksRootKey(school) });

  const create = useMutation({
    mutationFn: async (input: CreateExpenseInput) => {
      const res = await session.fetch(
        new Request(`${booksPrefix(school)}/expenses/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        }),
      );
      return readJson<SchoolExpense>(res, 'Could not record expense.');
    },
    onSuccess: refresh,
  });

  const approve = useMutation({
    mutationFn: async (id: number) => {
      const res = await session.fetch(new Request(`${booksPrefix(school)}/expenses/${id}/approve/`, { method: 'POST' }));
      return readJson<SchoolExpense>(res, 'Could not approve expense.');
    },
    onSuccess: refresh,
  });

  const reject = useMutation({
    mutationFn: async ({ id, reason }: { id: number; reason: string }) => {
      const res = await session.fetch(
        new Request(`${booksPrefix(school)}/expenses/${id}/reject/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason }),
        }),
      );
      return readJson<SchoolExpense>(res, 'Could not return expense.');
    },
    onSuccess: refresh,
  });

  const post = useMutation({
    mutationFn: async (id: number) => {
      const res = await session.fetch(new Request(`${booksPrefix(school)}/expenses/${id}/post/`, { method: 'POST' }));
      return readJson<SchoolExpense>(res, 'Could not post expense to the ledger.');
    },
    onSuccess: refresh,
  });

  const repeat = useMutation({
    mutationFn: async (id: number) => {
      const res = await session.fetch(new Request(`${booksPrefix(school)}/expenses/${id}/repeat/`, { method: 'POST' }));
      return readJson<SchoolExpense>(res, 'Could not schedule next month copy.');
    },
    onSuccess: refresh,
  });

  return { create, approve, reject, post, repeat };
}

// ---------------------------------------------------------------------------
// Suppliers / Vendors & Payables Aging
// ---------------------------------------------------------------------------

export interface SchoolSupplier {
  id: number;
  name: string;
  contact: string;
  phone: string;
  email: string;
  address: string;
  terms_days: number;
  status: 'active' | 'inactive';
  bills: number;
  balance_minor: number;
}

export interface SupplierInput {
  name: string;
  contact?: string;
  phone?: string;
  email?: string;
  address?: string;
  terms_days?: number;
  status?: 'active' | 'inactive';
}

export interface SupplierStatementLine {
  date: string;
  kind: string;
  reference: string;
  description: string;
  charge_minor: number;
  paid_minor: number;
  balance_minor: number;
}

export interface SupplierStatement {
  supplier: string;
  terms_days: number;
  lines: SupplierStatementLine[];
  balance_minor: number;
}

export interface PayablesAgingRow {
  supplier_id: number;
  supplier: string;
  current: number;
  days_1_30: number;
  days_31_60: number;
  days_61_90: number;
  over_90: number;
  total_minor: number;
}

export interface PayablesAging {
  as_of: string;
  results: PayablesAgingRow[];
  total_minor: number;
  totals: {
    current: number;
    days_1_30: number;
    days_31_60: number;
    days_61_90: number;
    over_90: number;
  };
}

export function useSchoolSuppliers(school: number) {
  return useQuery({
    queryKey: [...booksRootKey(school), 'suppliers'],
    queryFn: async () => {
      const res = await session.fetch(new Request(`${booksPrefix(school)}/suppliers/`, { method: 'GET' }));
      const data = await readJson<{ results: SchoolSupplier[] }>(res, 'Could not load vendors.');
      return data.results ?? [];
    },
  });
}

export function usePayablesAging(school: number) {
  return useQuery({
    queryKey: [...booksRootKey(school), 'payables-aging'],
    queryFn: async () => {
      const res = await session.fetch(new Request(`${booksPrefix(school)}/payables/aging/`, { method: 'GET' }));
      return readJson<PayablesAging>(res, 'Could not load payables aging.');
    },
  });
}

export function useSupplierStatement(school: number, supplierId: number | null) {
  return useQuery({
    queryKey: [...booksRootKey(school), 'supplier-statement', supplierId],
    enabled: supplierId !== null,
    queryFn: async () => {
      const res = await session.fetch(
        new Request(`${booksPrefix(school)}/suppliers/${supplierId}/statement/`, { method: 'GET' }),
      );
      return readJson<SupplierStatement>(res, 'Could not load vendor statement.');
    },
  });
}

export function useSupplierActions(school: number) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: booksRootKey(school) });

  const create = useMutation({
    mutationFn: async (input: SupplierInput) => {
      const res = await session.fetch(
        new Request(`${booksPrefix(school)}/suppliers/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        }),
      );
      return readJson<SchoolSupplier>(res, 'Could not add vendor.');
    },
    onSuccess: refresh,
  });

  const update = useMutation({
    mutationFn: async ({ id, patch }: { id: number; patch: Partial<SupplierInput> }) => {
      const res = await session.fetch(
        new Request(`${booksPrefix(school)}/suppliers/${id}/`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        }),
      );
      return readJson<SchoolSupplier>(res, 'Could not update vendor.');
    },
    onSuccess: refresh,
  });

  return { create, update };
}

// ---------------------------------------------------------------------------
// Payroll & Tax Profile
// ---------------------------------------------------------------------------

export interface SchoolTaxProfile {
  legal_form: 'COMPANY' | 'SOLE_PROPRIETOR' | 'EXEMPT_ORGANISATION';
  tin: string;
  nssf_employer_code: string;
  vat_registered: boolean;
  exemption_ruling_ref: string;
  exemption_expires_on: string | null;
  lst_month: number;
  recorded_by: string;
  recorded_at: string;
  verified_by: string | null;
  verified_at: string | null;
  verified: boolean;
}

export interface PayrollEmployee {
  id: number;
  full_name: string;
  national_id: string;
  tin: string;
  nssf_number: string;
  residency: 'RESIDENT' | 'NON_RESIDENT';
  base_salary_ugx: number;
  payout_channel: 'BANK' | 'MOBILE_MONEY';
  payout_account: string;
  active: boolean;
}

export interface PayrollRunSummary {
  id: number;
  month: string;
  status: string;
  staff: number;
  gross_ugx: number;
  net_ugx: number;
}

export interface PayrollRunLine {
  employee_id: number;
  full_name: string;
  gross_ugx: number;
  lst_ugx: number;
  chargeable_ugx: number;
  paye_ugx: number;
  employee_nssf_ugx: number;
  other_ugx: number;
  net_ugx: number;
  employer_nssf_ugx: number;
  cost_ugx: number;
}

export interface PayrollRunDetail {
  id: number;
  month: string;
  status: string;
  prepared_by: string;
  approved_by: string | null;
  approved_at: string | null;
  gross_ugx: number;
  lst_ugx: number;
  chargeable_ugx: number;
  paye_ugx: number;
  employee_nssf_ugx: number;
  other_ugx: number;
  net_ugx: number;
  employer_nssf_ugx: number;
  cost_ugx: number;
  statutory_ugx: number;
  lines: PayrollRunLine[];
  remittance: {
    ura_prn: string;
    nssf_receipt: string;
    remitted_by: string;
    remitted_at: string;
  } | null;
}

export function useSchoolTaxProfile(school: number) {
  return useQuery({
    queryKey: [...booksRootKey(school), 'tax-profile'],
    queryFn: async () => {
      const res = await session.fetch(new Request(`${booksPrefix(school)}/tax-profile/`, { method: 'GET' }));
      if (res.status === 404) return null;
      return readJson<SchoolTaxProfile>(res, 'Could not load tax profile.');
    },
  });
}

export function usePayrollEmployees(school: number) {
  return useQuery({
    queryKey: [...booksRootKey(school), 'payroll-employees'],
    queryFn: async () => {
      const res = await session.fetch(new Request(`${booksPrefix(school)}/payroll/employees/`, { method: 'GET' }));
      const data = await readJson<{ employees: PayrollEmployee[] }>(res, 'Could not load staff register.');
      return data.employees ?? [];
    },
  });
}

export function usePayrollRuns(school: number) {
  return useQuery({
    queryKey: [...booksRootKey(school), 'payroll-runs'],
    queryFn: async () => {
      const res = await session.fetch(new Request(`${booksPrefix(school)}/payroll/runs/`, { method: 'GET' }));
      const data = await readJson<{ runs: PayrollRunSummary[] }>(res, 'Could not load payroll runs.');
      return data.runs ?? [];
    },
  });
}

export function usePayrollRunDetail(school: number, runId: number | null) {
  return useQuery({
    queryKey: [...booksRootKey(school), 'payroll-run', runId],
    enabled: runId !== null,
    queryFn: async () => {
      const res = await session.fetch(new Request(`${booksPrefix(school)}/payroll/runs/${runId}/`, { method: 'GET' }));
      return readJson<PayrollRunDetail>(res, 'Could not load payroll run details.');
    },
  });
}

export function usePayrollActions(school: number) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: booksRootKey(school) });

  const saveTaxProfile = useMutation({
    mutationFn: async (input: {
      legal_form: 'COMPANY' | 'SOLE_PROPRIETOR' | 'EXEMPT_ORGANISATION';
      tin: string;
      nssf_employer_code: string;
      vat_registered: boolean;
      exemption_ruling_ref?: string;
      exemption_expires_on?: string | null;
      lst_month: number;
    }) => {
      const res = await session.fetch(
        new Request(`${booksPrefix(school)}/tax-profile/`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        }),
      );
      return readJson<SchoolTaxProfile>(res, 'Could not save school tax profile.');
    },
    onSuccess: refresh,
  });

  const verifyTaxProfile = useMutation({
    mutationFn: async () => {
      const res = await session.fetch(new Request(`${booksPrefix(school)}/tax-profile/verify/`, { method: 'POST' }));
      return readJson<SchoolTaxProfile>(res, 'Could not verify tax profile.');
    },
    onSuccess: refresh,
  });

  const addEmployee = useMutation({
    mutationFn: async (input: Omit<PayrollEmployee, 'id' | 'active'>) => {
      const res = await session.fetch(
        new Request(`${booksPrefix(school)}/payroll/employees/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        }),
      );
      return readJson<PayrollEmployee>(res, 'Could not add employee to staff register.');
    },
    onSuccess: refresh,
  });

  const toggleEmployeeActive = useMutation({
    mutationFn: async ({ id, active }: { id: number; active: boolean }) => {
      const res = await session.fetch(
        new Request(`${booksPrefix(school)}/payroll/employees/${id}/`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ active }),
        }),
      );
      return readJson<PayrollEmployee>(res, 'Could not update employee status.');
    },
    onSuccess: refresh,
  });

  const prepareRun = useMutation({
    mutationFn: async (month: string) => {
      const res = await session.fetch(
        new Request(`${booksPrefix(school)}/payroll/runs/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ month }),
        }),
      );
      return readJson<PayrollRunDetail>(res, 'Could not prepare payroll run.');
    },
    onSuccess: refresh,
  });

  const approveRun = useMutation({
    mutationFn: async (runId: number) => {
      const res = await session.fetch(
        new Request(`${booksPrefix(school)}/payroll/runs/${runId}/approve/`, { method: 'POST' }),
      );
      return readJson<PayrollRunDetail>(res, 'Could not approve payroll run.');
    },
    onSuccess: refresh,
  });

  const remitRun = useMutation({
    mutationFn: async ({ runId, ura_prn, nssf_receipt }: { runId: number; ura_prn: string; nssf_receipt: string }) => {
      const res = await session.fetch(
        new Request(`${booksPrefix(school)}/payroll/runs/${runId}/remittance/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ura_prn, nssf_receipt }),
        }),
      );
      return readJson<PayrollRunDetail>(res, 'Could not record statutory remittance.');
    },
    onSuccess: refresh,
  });

  const downloadExport = async (runId: number, file: 'disbursement.csv' | 'paye-return.csv' | 'nssf-schedule.csv' | 'payslips.pdf') => {
    const res = await session.fetch(new Request(`${booksPrefix(school)}/payroll/runs/${runId}/${file}`, { method: 'GET' }));
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(typeof body?.detail === 'string' ? body.detail : `Could not download ${file}.`);
    }
    return { text: file.endsWith('.csv') ? await res.text() : undefined, blob: file.endsWith('.pdf') ? await res.blob() : undefined };
  };

  return {
    saveTaxProfile,
    verifyTaxProfile,
    addEmployee,
    toggleEmployeeActive,
    prepareRun,
    approveRun,
    remitRun,
    downloadExport,
  };
}
