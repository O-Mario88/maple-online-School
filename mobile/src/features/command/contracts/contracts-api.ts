/**
 * Maple's contracts with schools, for its admins: the list with its figures (GET /api/v1/command/contracts/), and what
 * an admin does to them: drafting a contract, moving it to negotiation and signature, renewing it, changing its
 * discount, ending it, emailing renewal notices, taking contracts on as account manager, and the register as a PDF.
 * Each action answers with the API's refusal, if any, in its own words, and reloads the list when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { ContractOutcome, ContractsLive } from '@/features/command/finance/ContractsViews';
import { api } from '@/lib/api/client';
import { saveFile } from '@/lib/files/save-file';

import { type ApiContract, contractRow } from './contracts-data';

const KEY = ['command', 'contracts'] as const;
const LOAD_FAILED = 'Could not load Maple’s contracts.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useMapleContracts() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/contracts/');
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export type ContractActions = Omit<ContractsLive, 'exportRows'>;

type Answer<T> = Promise<{ data?: T; error?: unknown; response: Response }>;

async function answered<T>(answer: Answer<T>): Promise<{ data?: T; error?: string }> {
  try {
    const { data, error, response } = await answer;
    return error || !response.ok ? { error: problem(error) } : { data };
  } catch {
    return { error: SEND_FAILED };
  }
}

export function useContractActions(): ContractActions {
  const client = useQueryClient();
  return useMemo<ContractActions>(() => {
    const reload = () => client.invalidateQueries({ queryKey: KEY });
    const done = async <T,>(answer: Answer<T>): Promise<{ data?: T; error?: string }> => {
      const out = await answered(answer);
      if (!out.error) await reload();
      return out;
    };
    const contract = async (answer: Answer<ApiContract>): Promise<ContractOutcome> => {
      const out = await done(answer);
      return out.error || !out.data ? { error: out.error ?? SEND_FAILED } : { contract: contractRow(out.data) };
    };
    const path = (number: string) => ({ params: { path: { number } } });
    const base = '/api/v1/command/contracts/';
    return {
      create: (n) =>
        contract(api.POST(base, { body: { institution: n.institution, type: n.type, value_ugx: n.value, discount_pct: n.discount, approved: false, starts_on: n.start, years: n.years, billing: n.billing } })),
      advance: (id) => contract(api.POST('/api/v1/command/contracts/{number}/advance/', path(id))),
      renew: (id, years, uplift) => contract(api.POST('/api/v1/command/contracts/{number}/renew/', { ...path(id), body: { years, uplift_pct: uplift } })),
      discount: (id, pct, approved) => contract(api.POST('/api/v1/command/contracts/{number}/discount/', { ...path(id), body: { discount_pct: pct, approved } })),
      end: (id, reason) => contract(api.POST('/api/v1/command/contracts/{number}/end/', { ...path(id), body: { reason } })),
      notices: async (ids) => {
        const out = await done(api.POST('/api/v1/command/contracts/notices/', { body: { numbers: [...ids] } }));
        return out.error ? { error: out.error } : { sent: out.data?.sent ?? [], noEmail: out.data?.no_email ?? [] };
      },
      takeOn: async (ids) => ({ error: (await done(api.POST('/api/v1/command/contracts/manager/', { body: { numbers: [...ids] } }))).error }),
      pdf: async (ids) => {
        const out = await answered(api.GET('/api/v1/command/contracts/pdf/', { params: { query: { number: [...ids] } }, parseAs: 'arrayBuffer' }));
        if (out.error || !out.data) return { error: out.error ?? SEND_FAILED };
        return { error: await saveFile('maple-contracts.pdf', out.data, 'application/pdf') };
      },
    };
  }, [client]);
}
