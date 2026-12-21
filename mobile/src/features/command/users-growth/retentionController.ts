/** What the Retention page runs on, from the API in real builds and from the sample in design builds. */
import { useMemo, useState } from 'react';

import type { CommandData } from '@/features/command/kit/CommandRoute';

import { type Cut, type Retention, START_CUT } from './retention';
import type { Days } from './usersGrowth';

export interface RetentionController {
  data: Retention;
  period: Days;
  setPeriod: (p: Days) => void;
  cut: Cut;
  narrow: (c: Partial<Cut>) => void;
  /** The figures are being counted again. */
  loading: boolean;
  /** What couldn't be read just now, or ''; the page still shows what it had. */
  problem: string;
  retry: () => void;
  /** Saves the figures as filtered and answers '' or why not. */
  exportCsv: (reason: string) => Promise<string>;
}

const DESIGN_ONLY = 'This is the design build. Reports are made only in the real app.';

export function useSampleRetention(c: CommandData): RetentionController {
  const data = c.retention.retention;
  const [period, setPeriod] = useState<Days>('30d');
  const [cut, setCut] = useState(START_CUT);
  return useMemo(
    () => ({ data, period, setPeriod, cut, narrow: (x) => setCut((was) => ({ ...was, ...x })), loading: false, problem: '', retry: () => undefined, exportCsv: async () => DESIGN_ONLY }),
    [data, period, cut],
  );
}
