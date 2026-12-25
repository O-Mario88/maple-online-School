/** What the Engagement page runs on, from the API in real builds and from the sample in design builds. */
import { useMemo, useState } from 'react';

import type { CommandData } from '@/features/command/kit/CommandRoute';

import { type Engagement, EVERYONE, type Segment } from './engagement';
import type { Period } from './usersGrowth';

export interface EngagementController {
  data: Engagement;
  period: Period;
  setPeriod: (p: Period) => void;
  segment: Segment;
  narrow: (s: Partial<Segment>) => void;
  /** The figures are being counted again. */
  loading: boolean;
  /** What couldn't be read just now, or ''; the page still shows what it had. */
  problem: string;
  retry: () => void;
  /** Saves the figures as filtered and answers '' or why not. */
  exportCsv: (reason: string) => Promise<string>;
}

const DESIGN_ONLY = 'This is the design build. Reports are made only in the real app.';

export function useSampleEngagement(c: CommandData): EngagementController {
  const data = c.engagement.engagement;
  const [period, setPeriod] = useState<Period>('30d');
  const [segment, setSegment] = useState(EVERYONE);
  return useMemo(
    () => ({
      data,
      period,
      setPeriod,
      segment,
      narrow: (s) => setSegment((was) => ({ ...was, ...s })),
      loading: false,
      problem: '',
      retry: () => undefined,
      exportCsv: async () => DESIGN_ONLY,
    }),
    [data, period, segment],
  );
}
