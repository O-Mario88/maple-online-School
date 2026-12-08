/**
 * Maple's own payroll, for its admins: the staff, their pay and the runs (GET /api/v1/command/payroll/), and changing
 * a salary, starting a month's run, submitting it, approving it and marking it paid. Each action answers with the
 * API's refusal, if any, in its own words, and reloads the payroll when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

export type NewSalary = components['schemas']['MapleSalaryNew'];

const KEY = ['command', 'payroll'] as const;
const LOAD_FAILED = 'Could not load Maple’s payroll.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useMaplePayroll() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/payroll/');
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

/** What an admin does to the payroll; each resolves to the refusal to show, or nothing when it went through. */
export interface PayrollActions {
  salary: (ref: string, change: NewSalary) => Promise<string | undefined>;
  start: (period: string) => Promise<string | undefined>;
  submit: (period: string, varianceReviewed: boolean) => Promise<string | undefined>;
  approve: (period: string) => Promise<string | undefined>;
  pay: (period: string) => Promise<string | undefined>;
}

export function usePayrollActions(): PayrollActions {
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
  const month = (period: string) => ({ params: { path: { period } } });
  return {
    salary: (ref, change) => done(api.POST('/api/v1/command/payroll/staff/{ref}/salary/', { params: { path: { ref } }, body: change })),
    start: (period) => done(api.POST('/api/v1/command/payroll/runs/', { body: { period } })),
    submit: (period, varianceReviewed) => done(api.POST('/api/v1/command/payroll/runs/{period}/submit/', { ...month(period), body: { variance_reviewed: varianceReviewed } })),
    approve: (period) => done(api.POST('/api/v1/command/payroll/runs/{period}/approve/', month(period))),
    pay: (period) => done(api.POST('/api/v1/command/payroll/runs/{period}/pay/', month(period))),
  };
}
