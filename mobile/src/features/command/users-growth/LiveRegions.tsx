/**
 * Maple Command › Users & Growth › Regions in real builds: the design (RegionsViews) on the Go API, which counts the
 * countries' people, schools and revenue, judges the server regions, and asks the analytics service for the rates.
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
import type { Regions } from './regions';
import type { RegionsController } from './regionsController';
import { REGIONS_TITLE, RegionsDesk, RegionsPhone } from './RegionsViews';
import type { Days } from './usersGrowth';

const FAILED = 'Something went wrong. Please try again.';
const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
/** Server health is judged by the minute, so the page asks again that often while it is open. */
const AGAIN_MS = 60_000;

const why = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? FAILED;

async function readRegions(period: Days): Promise<Regions> {
  const { data, error } = await api.GET('/api/v1/command/regions/', { params: { query: { window: period } } });
  if (!data) throw new Error(why(error));
  return data;
}

function useLiveRegions() {
  const [period, setPeriod] = useState<Days>('30d');
  const read = useQuery({ queryKey: ['command', 'regions', period], queryFn: () => readRegions(period), placeholderData: keepPreviousData, staleTime: AGAIN_MS, refetchInterval: AGAIN_MS });
  const through = read.data?.through ?? 'report';
  const exportCsv = useCallback(
    async (reason: string) => {
      try {
        const { data, error } = await api.POST('/api/v1/command/regions/export/', { params: { query: { window: period } }, body: { reason }, parseAs: 'text' });
        if (typeof data !== 'string') return why(error);
        await saveCsv(`maple-regions-${through}.csv`, data);
        return '';
      } catch {
        return FAILED;
      }
    },
    [period, through],
  );
  const problem = read.isError ? read.error.message || FAILED : '';
  const retry = () => void read.refetch();
  const r: RegionsController | null = read.data ? { data: read.data, period, setPeriod, loading: read.isPlaceholderData, problem, retry, exportCsv } : null;
  return { r, period, setPeriod, problem, retry };
}

export function LiveRegions(_: { title?: string }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const { r, period, setPeriod, problem, retry } = useLiveRegions();
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  if (r) return wide ? <RegionsDesk me={person} r={r} /> : <RegionsPhone me={person} r={r} />;
  const Frame = wide ? GrowthDesk : GrowthPhone;
  return (
    <Frame me={person} page={REGIONS_TITLE} sample={null} days={period} onDays={setPeriod}>
      {problem ? (
        <>
          <ErrorText message={problem} />
          <Button label="Try again" icon="sync" variant="secondary" onPress={retry} />
        </>
      ) : (
        <Loading label="Counting each country’s people" />
      )}
    </Frame>
  );
}
