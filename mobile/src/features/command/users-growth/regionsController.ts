/** What the Regions page runs on, from the API in real builds and from the sample in design builds. */
import { useMemo, useState } from 'react';

import type { CommandData } from '@/features/command/kit/CommandRoute';

import type { Regions } from './regions';
import type { Days } from './usersGrowth';

export interface RegionsController {
  data: Regions;
  period: Days;
  setPeriod: (p: Days) => void;
  /** The figures are being counted again. */
  loading: boolean;
  /** What couldn't be read just now, or ''; the page still shows what it had. */
  problem: string;
  retry: () => void;
  /** Saves the figures and answers '' or why not. */
  exportCsv: (reason: string) => Promise<string>;
}

const DESIGN_ONLY = 'This is the design build. Reports are made only in the real app.';

export function useSampleRegions(c: CommandData): RegionsController {
  const data = c.regions.regions;
  const [period, setPeriod] = useState<Days>('30d');
  return useMemo(() => ({ data, period, setPeriod, loading: false, problem: '', retry: () => undefined, exportCsv: async () => DESIGN_ONLY }), [data, period]);
}
