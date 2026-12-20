/**
 * Platform Command › Finance › Treasury API hooks (api/internal/books/treasury.go).
 *
 * Reads live daily treasury controls & payout freeze state, and posts provider clearing
 * settlements and daily segregated-wallet sweeps to the Go ledger.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

export interface TreasuryControl {
  name: string;
  passed: boolean;
  variance: number;
  detail: string;
}

export interface TreasurySummary {
  controls: TreasuryControl[];
  sweep_ugx: number;
  margin: number;
  freeze_now: boolean;
  payouts_frozen: boolean;
}

export type SettlementMethod = 'mtn_momo' | 'airtel_money' | 'card';
export type SettlementAccount = 'wallet' | 'operating';

export interface RecordSettlementInput {
  reference: string;
  method: SettlementMethod;
  account: SettlementAccount;
  amount_ugx: number;
}

export interface RecordSweepInput {
  reference: string;
  amount_ugx: number;
}

export const TREASURY_QUERY_KEY = ['command', 'treasury'] as const;

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof body?.detail === 'string' && body.detail.trim() ? body.detail : fallback;
    throw new Error(detail);
  }
  return body as T;
}

export async function fetchTreasury(): Promise<TreasurySummary> {
  const res = await session.fetch(new Request(`${API_URL}/api/v1/command/treasury/`, { method: 'GET' }));
  return readJson<TreasurySummary>(res, 'Could not load treasury controls.');
}

export async function postTreasurySettlement(input: RecordSettlementInput) {
  const res = await session.fetch(
    new Request(`${API_URL}/api/v1/command/treasury/settlements/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
  );
  return readJson<{ reference: string; amount_ugx: number; account: string }>(res, 'Could not record provider settlement.');
}

export async function postTreasurySweep(input: RecordSweepInput) {
  const res = await session.fetch(
    new Request(`${API_URL}/api/v1/command/treasury/sweeps/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
  );
  return readJson<{ reference: string; amount_ugx: number }>(res, 'Could not record daily treasury sweep.');
}

export function useTreasury() {
  return useQuery({
    queryKey: TREASURY_QUERY_KEY,
    queryFn: fetchTreasury,
  });
}

export function useTreasuryActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: TREASURY_QUERY_KEY });

  const recordSettlement = useMutation({
    mutationFn: postTreasurySettlement,
    onSuccess: refresh,
  });

  const recordSweep = useMutation({
    mutationFn: postTreasurySweep,
    onSuccess: refresh,
  });

  return { recordSettlement, recordSweep };
}
