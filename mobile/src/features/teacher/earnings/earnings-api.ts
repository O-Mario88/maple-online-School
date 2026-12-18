/**
 * Live Go backend API hooks for Teacher Earnings, Escrow Ledger & Instant Payouts (/teach/earnings).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { TEACHER_HOME_KEY } from '@/features/teacher/home/home-api';
import { API_URL, session } from '@/lib/api/client';
import { saveFile } from '@/lib/files/save-file';

import type {
  EarningsRange,
  PayoutProvider,
  TeacherEarningsApiResponse,
} from './earnings-data';

export const TEACHER_EARNINGS_KEY = ['teacher', 'earnings'] as const;

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const data = (await res.json().catch(() => null)) as (T & { detail?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.detail ?? fallback);
  return data;
}

const STATEMENT_FAILED = 'Could not download the tax statement. Please try again.';

/**
 * Saves the teacher's tax statement for a calendar year as a PDF: their earnings by kind and every payout with the
 * withholding tax kept for URA, from Maple's ledger. Answers with what went wrong, if anything.
 */
export async function downloadTaxStatement(year: number): Promise<string | undefined> {
  try {
    const res = await session.fetch(new Request(`${API_URL}/api/v1/teacher/earnings/statement/?year=${year}`));
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { detail?: string } | null;
      return data?.detail ?? STATEMENT_FAILED;
    }
    return await saveFile(`${year}_Maple_Educator_Tax_Statement.pdf`, await res.arrayBuffer(), 'application/pdf');
  } catch {
    return STATEMENT_FAILED;
  }
}

export function useTeacherEarningsApi(range: EarningsRange) {
  return useQuery({
    queryKey: [...TEACHER_EARNINGS_KEY, range],
    queryFn: async (): Promise<TeacherEarningsApiResponse> => {
      // The newest month is the API's default: it knows which month that is.
      const query = range === 'month' ? '' : `?range=${encodeURIComponent(range)}`;
      const res = await session.fetch(new Request(`${API_URL}/api/v1/teacher/earnings/${query}`));
      return parseJson<TeacherEarningsApiResponse>(res, 'Could not load teacher earnings.');
    },
    staleTime: 30_000,
  });
}

export function useWithdrawTeacherEarnings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      amount_minor: number;
      provider: PayoutProvider;
      destination: string;
      method_id?: number;
    }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/teacher/earnings/withdraw/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      );
      return parseJson<{ id: number; reference: string; amount_minor: number }>(
        res,
        'Could not process withdrawal.',
      );
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: TEACHER_EARNINGS_KEY });
      void client.invalidateQueries({ queryKey: TEACHER_HOME_KEY });
    },
  });
}

/** What the Earnings page's goal and preference controls change; each changes only itself. 0 clears the goal. */
export interface EarningsSettingsChange {
  term_target_minor?: number;
  auto_withdraw?: boolean;
  payout_alerts?: boolean;
  escrow_alerts?: boolean;
}

export function useSaveEarningsSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: EarningsSettingsChange) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/teacher/earnings/settings/`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      );
      return parseJson<TeacherEarningsApiResponse['settings']>(res, 'Could not save your earnings settings.');
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: TEACHER_EARNINGS_KEY });
    },
  });
}

export function useAddTeacherPayoutMethod() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      provider: PayoutProvider;
      label: string;
      account_detail: string;
      is_primary: boolean;
    }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/teacher/earnings/methods/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      );
      return parseJson<{ id: number }>(res, 'Could not save payout method.');
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: TEACHER_EARNINGS_KEY });
    },
  });
}

export function useDeleteTeacherPayoutMethod() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/teacher/earnings/methods/${id}/`, {
          method: 'DELETE',
        }),
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { detail?: string } | null;
        throw new Error(data?.detail ?? 'Could not remove payout method.');
      }
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: TEACHER_EARNINGS_KEY });
    },
  });
}
