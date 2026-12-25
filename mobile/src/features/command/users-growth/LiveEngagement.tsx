/**
 * Maple Command › Users & Growth › Engagement in real builds: the design (EngagementViews) on the Go API, which counts
 * people's days and asks the analytics service for the rates.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import type { CmdMe } from '@/features/command/kit/CommandFrame';
import { api } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';

import { type Engagement, EVERYONE, type Segment, segmentQuery } from './engagement';
import type { EngagementController } from './engagementController';
import { ENGAGEMENT_TITLE, EngagementDesk, EngagementPhone } from './EngagementViews';
import { GrowthDesk, GrowthPhone } from './GrowthFrame';
import type { Period } from './usersGrowth';

const FAILED = 'Something went wrong. Please try again.';
const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
/** The figures are of finished days, so they rarely change. */
const FRESH_MS = 5 * 60_000;

const why = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? FAILED;

async function readEngagement(period: Period, segment: Segment): Promise<Engagement> {
  const { data, error } = await api.GET('/api/v1/command/engagement/', { params: { query: { window: period, ...segmentQuery(segment) } } });
  if (!data) throw new Error(why(error));
  return data;
}

function useLiveEngagement() {
  const [period, setPeriod] = useState<Period>('30d');
  const [segment, setSegment] = useState(EVERYONE);
  const narrow = useCallback((s: Partial<Segment>) => setSegment((was) => ({ ...was, ...s })), []);
  const read = useQuery({ queryKey: ['command', 'engagement', period, segment], queryFn: () => readEngagement(period, segment), placeholderData: keepPreviousData, staleTime: FRESH_MS });
  const through = read.data?.through ?? 'report';
  const exportCsv = useCallback(
    async (reason: string) => {
      try {
        const { data, error } = await api.POST('/api/v1/command/engagement/export/', { params: { query: { window: period, ...segmentQuery(segment) } }, body: { reason }, parseAs: 'text' });
        if (typeof data !== 'string') return why(error);
        await saveCsv(`maple-engagement-${through}.csv`, data);
        return '';
      } catch {
        return FAILED;
      }
    },
    [period, segment, through],
  );
  const problem = read.isError ? read.error.message || FAILED : '';
  const retry = () => void read.refetch();
  const e: EngagementController | null = read.data ? { data: read.data, period, setPeriod, segment, narrow, loading: read.isPlaceholderData, problem, retry, exportCsv } : null;
  return { e, period, setPeriod, problem, retry };
}

export function LiveEngagement(_: { title?: string }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const { e, period, setPeriod, problem, retry } = useLiveEngagement();
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  if (e) return wide ? <EngagementDesk me={person} e={e} /> : <EngagementPhone me={person} e={e} />;
  const Frame = wide ? GrowthDesk : GrowthPhone;
  return (
    <Frame me={person} page={ENGAGEMENT_TITLE} sample={null} days={period} onDays={setPeriod}>
      {problem ? (
        <>
          <ErrorText message={problem} />
          <Button label="Try again" icon="sync" variant="secondary" onPress={retry} />
        </>
      ) : (
        <Loading label="Counting how Maple is used" />
      )}
    </Frame>
  );
}
