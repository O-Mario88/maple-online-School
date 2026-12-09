/**
 * Maple's own payroll, for its admins: the staff, their pay and the runs (GET /api/v1/command/payroll/), and what an
 * admin does to it: submitting the month's run, approving a run, recording the statutory payments, changing a salary
 * and emailing a payslip. Each action answers with the API's refusal, if any, in its own words, and reloads the
 * payroll when it went through. Looking at pay is logged and changes nothing on the page.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { PayrollLive, PayrollOutcome } from '@/features/command/finance/PayrollViews';
import { api } from '@/lib/api/client';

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

export type PayrollActions = Omit<PayrollLive, 'exportRows'>;

type Answer = Promise<{ error?: unknown; response: Response }>;

async function sent(answer: Answer): Promise<PayrollOutcome> {
  try {
    const { error, response } = await answer;
    return error || !response.ok ? { error: problem(error) } : {};
  } catch {
    return { error: SEND_FAILED };
  }
}

export function usePayrollActions(): PayrollActions {
  const client = useQueryClient();
  return useMemo<PayrollActions>(() => {
    const done = async (answer: Answer): Promise<PayrollOutcome> => {
      const out = await sent(answer);
      if (!out.error) await client.invalidateQueries({ queryKey: KEY });
      return out;
    };
    const month = (period: string) => ({ params: { path: { period } } });
    const logged = (body: { action: 'payslip_viewed' | 'salaries_shown'; staff_ref?: string }) => {
      void sent(api.POST('/api/v1/command/payroll/access/', { body }));
    };
    return {
      submit: async (run, varianceReviewed) => {
        const period = run.ref ?? '';
        // A month offered as a draft has no run yet: start it, then submit it.
        const started = await sent(api.POST('/api/v1/command/payroll/runs/', { body: { period } }));
        if (started.error && !/already/i.test(started.error)) return started;
        return done(api.POST('/api/v1/command/payroll/runs/{period}/submit/', { ...month(period), body: { variance_reviewed: varianceReviewed } }));
      },
      approve: (run) => done(api.POST('/api/v1/command/payroll/runs/{period}/approve/', month(run.ref ?? ''))),
      payStatutory: (reference) => {
        const closed = client.getQueryData<{ closed_period: string }>(KEY)?.closed_period ?? '';
        return done(api.POST('/api/v1/command/payroll/statutory/', { body: { period: closed, reference } }));
      },
      salary: (s, c) =>
        done(
          api.POST('/api/v1/command/payroll/staff/{ref}/salary/', {
            params: { path: { ref: s.id } },
            body: { gross_ugx: c.gross, effective_on: c.effective, reason: c.reason, approved_by: c.approvedBy ?? '' },
          }),
        ),
      sendPayslip: (s) => sent(api.POST('/api/v1/command/payroll/staff/{ref}/payslip/', { params: { path: { ref: s.id } } })),
      viewed: (s) => logged({ action: 'payslip_viewed', staff_ref: s.id }),
      salariesShown: () => logged({ action: 'salaries_shown' }),
    };
  }, [client]);
}
