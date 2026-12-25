/**
 * Maple Command › Users & Growth › Retention in real builds: the design (RetentionViews) on the Go API, which counts
 * who came, paid and left, and asks the analytics service for the rates.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import type { CmdMe } from '@/features/command/kit/CommandFrame';
import { api } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';

import { GrowthDesk, GrowthPhone } from './GrowthFrame';
import { type Cut, cutQuery, type Retention, START_CUT } from './retention';
import type { RetentionController } from './retentionController';
import { RETENTION_TITLE, RetentionDesk, RetentionPhone } from './RetentionViews';
import type { Days } from './usersGrowth';

const FAILED = 'Something went wrong. Please try again.';
const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
/** The figures are of finished days, so they rarely change. */
const FRESH_MS = 5 * 60_000;

const why = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? FAILED;

async function readRetention(period: Days, cut: Cut): Promise<Retention> {
  const { data, error } = await api.GET('/api/v1/command/retention/', { params: { query: { window: period, ...cutQuery(cut) } } });
  if (!data) throw new Error(why(error));
  return data;
}

function useLiveRetention() {
  const [period, setPeriod] = useState<Days>('30d');
  const [cut, setCut] = useState(START_CUT);
  const narrow = useCallback((c: Partial<Cut>) => setCut((was) => ({ ...was, ...c })), []);
  const read = useQuery({ queryKey: ['command', 'retention', period, cut], queryFn: () => readRetention(period, cut), placeholderData: keepPreviousData, staleTime: FRESH_MS });
  const through = read.data?.through ?? 'report';
  const exportCsv = useCallback(
    async (reason: string) => {
      try {
        const { data, error } = await api.POST('/api/v1/command/retention/export/', { params: { query: { window: period, ...cutQuery(cut) } }, body: { reason }, parseAs: 'text' });
        if (typeof data !== 'string') return why(error);
        await saveCsv(`maple-retention-${through}.csv`, data);
        return '';
      } catch {
        return FAILED;
      }
    },
    [period, cut, through],
  );
  const problem = read.isError ? read.error.message || FAILED : '';
  const retry = () => void read.refetch();
  const r: RetentionController | null = read.data ? { data: read.data, period, setPeriod, cut, narrow, loading: read.isPlaceholderData, problem, retry, exportCsv } : null;
  return { r, period, setPeriod, problem, retry };
}

export function LiveRetention(_: { title?: string }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const { r, period, setPeriod, problem, retry } = useLiveRetention();
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  if (r) return wide ? <RetentionDesk me={person} r={r} /> : <RetentionPhone me={person} r={r} />;
  const Frame = wide ? GrowthDesk : GrowthPhone;
  return (
    <Frame me={person} page={RETENTION_TITLE} sample={null} days={period} onDays={setPeriod}>
      {problem ? (
        <>
          <ErrorText message={problem} />
          <Button label="Try again" icon="sync" variant="secondary" onPress={retry} />
        </>
      ) : (
        <Loading label="Counting who stays and who leaves" />
      )}
    </Frame>
  );
}
